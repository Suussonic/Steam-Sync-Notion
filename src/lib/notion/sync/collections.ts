/**
 * Smaller collections: inventory, Workshop items, groups and in-game statistics.
 */

import type { Client } from "@notionhq/client";
import {
  getGameHeaderImageUrl,
  getGroupDetails,
  getWorkshopItemUrl,
  type GameStatEntry,
  type InventoryItem,
  type WorkshopItem,
} from "@/lib/steam/api";
import {
  isoDate,
  numberProperty,
  richText,
  textProperty,
  titleText,
  upsertPages,
} from "@/lib/notion/sync/upsert";

// ─── Inventory ────────────────────────────────────────────────────────────────

/** Maps Steam's item type text to one of the select options of the inventory database. */
function normaliseItemType(raw: string, source?: string): string {
  const r = raw.toLowerCase();
  if (/foil/.test(r) && /trading card/.test(r)) return "Foil Trading Card";
  if (/trading card/.test(r)) return "Trading Card";
  if (/background/.test(r)) return "Background";
  if (/emoticon/.test(r)) return "Emoticon";
  if (/profile modifier/.test(r)) return "Profile Modifier";
  if (/avatar frame/.test(r)) return "Avatar Frame";
  if (/mini.profile/.test(r)) return "Mini-Profile Background";
  if (/music kit/.test(r)) return "Music Kit";
  if (/graffiti|spray/.test(r)) return "Graffiti";
  if (/sticker/.test(r)) return "Sticker";
  if (/agent/.test(r)) return "Agent";
  if (/gloves|hand wraps/.test(r)) return "Gloves";
  if (raw.includes("\u2605") || /knife|karambit|butterfly|bayonet|falchion|flip|gut|huntsman|navaja|paracord|shadow|skeleton|stiletto|talon|ursus/.test(r)) return "Knife";
  if (/case/.test(r) && !/key/.test(r)) return "Case";
  if (/key/.test(r)) return "Key";
  return source === "CS2" ? "Weapon Skin" : "Autre";
}

/** One row per distinct item (class id) with its quantity. Returns the total number of items. */
export async function syncInventory(
  notion: Client,
  dbId: string,
  items: InventoryItem[],
  onProgress: (msg: string) => void
): Promise<number> {
  const byClassId = new Map<string, { item: InventoryItem; quantity: number }>();
  for (const item of items) {
    const entry = byClassId.get(item.classid);
    if (entry) entry.quantity++;
    else byClassId.set(item.classid, { item, quantity: 1 });
  }

  const synced = await upsertPages({
    notion,
    dbId,
    items: [...byClassId.values()],
    existingKey: (page) => textProperty(page, "Class ID") || undefined,
    keyOf: ({ item }) => item.classid,
    delayMs: 1000,
    build: ({ item, quantity }) => ({
      properties: {
        Objet: titleText(item.name),
        Jeu: { select: { name: item.source ?? "Autre" } },
        "Class ID": richText(item.classid),
        Type: { select: { name: normaliseItemType(item.type, item.source) } },
        Quantité: { number: quantity },
        "Image (URL)": { url: item.icon_url },
        Échangeable: { checkbox: item.tradable },
        Vendable: { checkbox: item.marketable },
      },
      cover: item.icon_url,
      icon: item.icon_url,
    }),
  });

  onProgress(`${synced} types d'objets synchronisés (${items.length} total).`);
  return items.length;
}

// ─── Workshop ─────────────────────────────────────────────────────────────────

export async function syncWorkshop(
  notion: Client,
  dbId: string,
  items: WorkshopItem[],
  onProgress: (msg: string) => void
): Promise<number> {
  const synced = await upsertPages({
    notion,
    dbId,
    items,
    existingKey: (page) => textProperty(page, "File ID") || undefined,
    keyOf: (item) => item.publishedfileid,
    delayMs: 1000,
    build: (item) => {
      const appId = item.consumer_appid || item.creator_appid;
      const created = isoDate(item.time_created);
      const updated = isoDate(item.time_updated);
      return {
        properties: {
          Titre: titleText(item.title),
          "File ID": richText(item.publishedfileid),
          "App ID": { number: appId },
          "URL Workshop": { url: getWorkshopItemUrl(item.publishedfileid) },
          ...(item.preview_url ? { "Preview (URL)": { url: item.preview_url } } : {}),
          ...(item.subscriptions != null ? { Abonnements: { number: item.subscriptions } } : {}),
          ...(item.favorited != null ? { Favoris: { number: item.favorited } } : {}),
          ...(item.views != null ? { Vues: { number: item.views } } : {}),
          ...(item.tags?.length
            ? { Tags: { multi_select: item.tags.map((t) => ({ name: (t.display_name ?? t.tag).slice(0, 100) })) } }
            : {}),
          ...(created ? { "Créé le": { date: { start: created } } } : {}),
          ...(updated ? { "Mis à jour le": { date: { start: updated } } } : {}),
        },
        cover: item.preview_url ?? getGameHeaderImageUrl(appId),
      };
    },
  });

  onProgress(`${synced} éléments Workshop synchronisés.`);
  return synced;
}

// ─── Groups ───────────────────────────────────────────────────────────────────

export async function syncGroups(
  notion: Client,
  dbId: string,
  groupIds: string[],
  onProgress: (msg: string) => void
): Promise<number> {
  if (groupIds.length === 0) return 0;
  const details = await getGroupDetails(groupIds);

  const synced = await upsertPages({
    notion,
    dbId,
    items: groupIds,
    existingKey: (page) => textProperty(page, "Groupe ID") || undefined,
    keyOf: (groupId) => groupId,
    delayMs: 600,
    build: (groupId) => {
      const group = details.get(groupId);
      return {
        properties: {
          Groupe: titleText(group?.name ?? `Groupe ${groupId}`),
          "Groupe ID": richText(groupId),
          "URL Steam": { url: group?.url ?? `https://steamcommunity.com/gid/${groupId}` },
          ...(group?.memberCount != null ? { Membres: { number: group.memberCount } } : {}),
          ...(group?.headline ? { Description: richText(group.headline) } : {}),
        },
        icon: group?.avatar,
      };
    },
  });

  onProgress(`${synced} groupes synchronisés.`);
  return synced;
}

// ─── In-game statistics ───────────────────────────────────────────────────────

export interface GameStats {
  gameName: string;
  appId: number;
  stats: GameStatEntry[];
}

export async function syncStats(
  notion: Client,
  dbId: string,
  statsData: GameStats[],
  onProgress: (msg: string) => void
): Promise<number> {
  const today = new Date().toISOString().split("T")[0];
  const rows = statsData.flatMap(({ gameName, appId, stats }) =>
    stats.slice(0, 100).map((stat) => ({ gameName, appId, stat }))
  );

  const synced = await upsertPages({
    notion,
    dbId,
    items: rows,
    existingKey: (page) => `${numberProperty(page, "App ID") ?? 0}::${textProperty(page, "Stat")}`,
    keyOf: ({ appId, stat }) => `${appId}::${stat.name}`,
    batchSize: 5,
    delayMs: 800,
    build: ({ gameName, appId, stat }) => ({
      properties: {
        Stat: titleText(stat.name),
        Jeu: richText(gameName),
        "App ID": { number: appId },
        Valeur: { number: stat.value },
        "Mis à jour": { date: { start: today } },
      },
    }),
  });

  onProgress(`${synced} statistiques synchronisées.`);
  return synced;
}
