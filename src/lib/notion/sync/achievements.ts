/**
 * Achievements: data fetched from Steam, the inline "Succès" table of each game page and the
 * global "Succès" database.
 */

import type { Client } from "@notionhq/client";
import {
  getGameAchievementSchema,
  getGlobalAchievementPercentages,
  getPlayerAchievements,
} from "@/lib/steam/api";
import { mapLimit } from "@/lib/infra/http";
import { batchProcess, fetchAllDatabasePages, notionRetry } from "@/lib/notion/client";
import { findOrCreateInlineDatabase } from "@/lib/notion/sync/scaffold";
import {
  checkboxProperty,
  isoDate,
  numberProperty,
  richText,
  textProperty,
  titleText,
  upsertPages,
} from "@/lib/notion/sync/upsert";

export interface AchievementEntry {
  apiname: string;
  displayName: string;
  description: string;
  /** Colored (unlocked) icon URL. */
  icon: string;
  /** Gray (locked) icon URL. */
  icongray: string;
  achieved: boolean;
  unlocktime: number;
  /** Share of all players that unlocked it, in percent. */
  globalPct: number;
  gameName: string;
  appId: number;
}

export interface GameAchievements {
  unlocked: number;
  total: number;
  entries: AchievementEntry[];
}

/** Achievements of every game that has some, fetched four games at a time. */
export async function fetchAchievementsForGames(
  steamId: string,
  games: Array<{ appid: number; name: string }>,
  onProgress: (msg: string) => void
): Promise<Map<number, GameAchievements>> {
  const result = new Map<number, GameAchievements>();

  const fetched = await mapLimit(games, 4, async (game) => {
    onProgress(`Succès de ${game.name}...`);
    const [achievements, schema, globalPct] = await Promise.all([
      getPlayerAchievements(steamId, game.appid),
      getGameAchievementSchema(game.appid),
      getGlobalAchievementPercentages(game.appid),
    ]);
    return { game, achievements, schema, globalPct };
  });

  for (const { game, achievements, schema, globalPct } of fetched) {
    if (achievements.length === 0) continue;

    const entries: AchievementEntry[] = achievements.map((a) => ({
      apiname: a.apiname,
      displayName: schema[a.apiname]?.displayName ?? a.apiname,
      description: schema[a.apiname]?.description ?? "",
      icon: schema[a.apiname]?.icon ?? "",
      icongray: schema[a.apiname]?.icongray ?? "",
      achieved: a.achieved === 1,
      unlocktime: a.unlocktime,
      globalPct: Math.round((globalPct[a.apiname] ?? 0) * 10) / 10,
      gameName: game.name,
      appId: game.appid,
    }));

    result.set(game.appid, {
      unlocked: entries.filter((e) => e.achieved).length,
      total: achievements.length,
      entries,
    });
  }

  return result;
}

/** Rarity class derived from the world unlock rate. */
export function rarityLabel(pct: number): string {
  if (pct >= 50) return "Commun";
  if (pct >= 20) return "Peu commun";
  if (pct >= 10) return "Rare";
  if (pct >= 5) return "Très rare";
  return "Légendaire";
}

// ─── Per-game table ───────────────────────────────────────────────────────────

function buildGameAchievementsDbSchema() {
  return {
    Succès: { title: {} },
    Description: { rich_text: {} },
    Image: { files: {} },
    Débloqué: { checkbox: {} },
    "Débloqué le": { date: {} },
    "Taux mondial (%)": { number: { format: "number" as const } },
    Rareté: { select: { options: [] } },
    API: { rich_text: {} },
  };
}

/**
 * Creates or updates the inline "Succès" table of a game page: one row per achievement with its
 * icon, description, world unlock rate, rarity and unlock date. Unchanged rows are not rewritten.
 * Returns the data source id of the table.
 */
export async function syncGameAchievementsDatabase(
  notion: Client,
  pageId: string,
  { entries, unlocked }: GameAchievements,
  existingDbId?: string
): Promise<string> {
  const percent = entries.length > 0 ? Math.round((unlocked / entries.length) * 100) : 0;
  const title = `Succès — ${unlocked}/${entries.length} (${percent}%)`;
  const dbId = await findOrCreateInlineDatabase(notion, pageId, existingDbId, title, buildGameAchievementsDbSchema());

  // Keep the completion counter of the table title current
  if (existingDbId === dbId) {
    await notionRetry(() =>
      notion.dataSources.update({ data_source_id: dbId, title: [{ type: "text", text: { content: title } }] })
    ).catch(() => undefined);
  }

  // Unlocked first (most recent first), then locked from the most to the least common
  const sorted = [...entries].sort((a, b) =>
    a.achieved !== b.achieved
      ? Number(b.achieved) - Number(a.achieved)
      : a.achieved
      ? b.unlocktime - a.unlocktime
      : b.globalPct - a.globalPct
  );

  await upsertPages({
    notion,
    dbId,
    items: sorted,
    existingKey: (page) => textProperty(page, "API") || undefined,
    keyOf: (entry) => entry.apiname,
    batchSize: 3,
    delayMs: 500,
    build: (entry) => {
      const iconUrl = (entry.achieved ? entry.icon || entry.icongray : entry.icongray || entry.icon) || null;
      const unlockDate = entry.achieved ? isoDate(entry.unlocktime) : null;
      return {
        properties: {
          Succès: titleText(entry.displayName),
          Description: richText(entry.description || "—"),
          Image: { files: iconUrl ? [{ name: "icône", type: "external", external: { url: iconUrl } }] : [] },
          Débloqué: { checkbox: entry.achieved },
          "Taux mondial (%)": { number: entry.globalPct },
          Rareté: { select: { name: rarityLabel(entry.globalPct) } },
          API: richText(entry.apiname),
          ...(unlockDate ? { "Débloqué le": { date: { start: unlockDate } } } : {}),
        },
        icon: iconUrl,
      };
    },
  });

  return dbId;
}

// ─── Global database ──────────────────────────────────────────────────────────

const achievementKey = (appId: number, name: string) => `${appId}::${name}`;

/**
 * Global "Succès" database: the achievements already unlocked, for every game. The complete
 * list (locked ones included) lives in the table of each game page. Returns the unlocked count.
 */
export async function syncAchievements(
  notion: Client,
  dbId: string,
  achievementsMap: Map<number, GameAchievements>,
  onProgress: (msg: string) => void
): Promise<number> {
  const unlocked = [...achievementsMap.values()].flatMap((g) => g.entries).filter((e) => e.achieved);
  if (unlocked.length === 0) return 0;

  const existing = new Map<string, { pageId: string; isUnlocked: boolean }>();
  for (const page of await fetchAllDatabasePages(notion, dbId)) {
    existing.set(achievementKey(numberProperty(page, "App ID") ?? 0, textProperty(page, "Succès")), {
      pageId: page.id,
      isUnlocked: checkboxProperty(page, "Débloqué"),
    });
  }

  const toCreate: AchievementEntry[] = [];
  const toUpdate: Array<{ pageId: string; entry: AchievementEntry }> = [];
  for (const entry of unlocked) {
    const row = existing.get(achievementKey(entry.appId, entry.displayName));
    if (!row) toCreate.push(entry);
    else if (!row.isUnlocked) toUpdate.push({ pageId: row.pageId, entry });
  }

  onProgress(`${toCreate.length} succès débloqués à ajouter · ${toUpdate.length} déblocages...`);

  let created = 0;
  await batchProcess(toCreate, 5, 1000, async (entry) => {
    const unlockDate = isoDate(entry.unlocktime);
    const iconUrl = entry.icon || entry.icongray || null;
    await notionRetry(
      () =>
        notion.pages.create({
          parent: { type: "data_source_id", data_source_id: dbId },
          ...(iconUrl ? { icon: { type: "external", external: { url: iconUrl } } } : {}),
          properties: {
            Succès: titleText(entry.displayName),
            Jeu: richText(entry.gameName),
            "App ID": { number: entry.appId },
            Description: richText(entry.description),
            "Rareté (%)": { number: entry.globalPct },
            Débloqué: { checkbox: true },
            ...(entry.icon ? { "Image (URL)": { url: entry.icon } } : {}),
            ...(unlockDate ? { "Débloqué le": { date: { start: unlockDate } } } : {}),
          },
        }),
      { write: true }
    );
    created++;
    if (created % 50 === 0) onProgress(`Succès débloqués : ${created}/${toCreate.length}...`);
  });

  await batchProcess(toUpdate, 5, 1000, async ({ pageId, entry }) => {
    const unlockDate = isoDate(entry.unlocktime);
    await notionRetry(() =>
      notion.pages.update({
        page_id: pageId,
        properties: {
          Débloqué: { checkbox: true },
          ...(unlockDate ? { "Débloqué le": { date: { start: unlockDate } } } : {}),
        },
      })
    );
  });

  return unlocked.length;
}
