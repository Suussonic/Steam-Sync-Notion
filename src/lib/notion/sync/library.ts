/**
 * Library database: one page per owned game (properties, cover, gallery, DLC, achievements and
 * community items), created once and then refreshed in place.
 */

import type { Client } from "@notionhq/client";
import type { PageObjectResponse } from "@notionhq/client/build/src/api-endpoints";
import type {
  AppDetails,
  CommunityItem,
  DlcDetail,
  OwnedGame,
  RecentlyPlayedGame,
} from "@/lib/steam/api";
import type { SteamapisAppDetails } from "@/lib/steam/steamapis";
import { getGameImages } from "@/lib/steam/images";
import { syncLog } from "@/lib/infra/logger";
import { batchProcess, fetchAllDatabasePages, isPageUnchanged, notionRetry } from "@/lib/notion/client";
import type { CoverImageType } from "@/lib/config/sync-config";
import { syncGameAchievementsDatabase, type GameAchievements } from "@/lib/notion/sync/achievements";
import { buildCommunityItemBlocks, syncGameCommunityDatabase } from "@/lib/notion/sync/community";
import { buildDlcItems, syncGameDlcDatabase, type DlcItem } from "@/lib/notion/sync/dlc";
import { buildGameImageBlocks, removeLegacyDlcList, replaceGalleryBlocks } from "@/lib/notion/sync/game-page";
import { buildGameProperties, resolveCoverUrl } from "@/lib/notion/sync/game-properties";
import type { StoreExtras } from "@/lib/notion/sync/item-properties";
import { checkboxProperty, numberProperty, richText, textProperty } from "@/lib/notion/sync/upsert";

/** Steam data indexed by app id, fetched before the library is written. */
export interface LibraryContext {
  recentByAppId: Map<number, RecentlyPlayedGame>;
  achievements: Map<number, GameAchievements>;
  storeDetails: Map<number, AppDetails>;
  /** Batch store data: tags, reviews, Steam Deck verdict and image assets. */
  storeExtras: StoreExtras;
  playerCounts: Map<number, number>;
  steamapisDetails: Map<number, SteamapisAppDetails>;
  dlcDetails: Map<number, DlcDetail[]>;
  community: Map<number, CommunityItem[]>;
}

/** Per-user switches that change how much work a game page needs. */
export interface LibraryOptions {
  coverImageType: CoverImageType;
  /** Notion number format of the price columns (the currency of the configured country). */
  priceFormat: string;
  /** Create the inline per-game community database (one row per item, slow). */
  includeCommunityDb: boolean;
  /** Create the inline DLC table. */
  includeDlcDb: boolean;
  /** Create the inline achievements table. */
  achievementsInGamePages: boolean;
  /** Time budget of a scheduled run (epoch milliseconds): games met after it are left for the next run. */
  deadline?: number;
  /** Called when a game was left for the next run because the deadline passed. */
  onDeadline?: () => void;
}

/** What a previous sync recorded on a game page: version markers and ids of its inline tables. */
interface ExistingGame {
  page: PageObjectResponse;
  galleryV4: boolean;
  galleryV5: boolean;
  /** The DLC list of older versions was removed from the page body. */
  dlcV3: boolean;
  /** The user declared that every DLC of the game is owned (Steam cannot tell). */
  allDlcOwned: boolean;
  dlcDbId?: string;
  communityImages: boolean;
  communityDbId?: string;
  communityCount?: number;
  achievementsDone: boolean;
  achievementsDbId?: string;
  achievementsUnlocked?: number;
  achievementsTotal?: number;
}

const GALLERY_MARKERS = {
  Galerie: { checkbox: true },
  "Galerie v2": { checkbox: true },
  "Galerie v3": { checkbox: true },
  "Galerie v4": { checkbox: true },
};

/** Recorded once a page no longer holds the DLC list that older versions wrote in its body. */
const DLC_LIST_REMOVED = { "DLC v3": { checkbox: true } };

const external = (url: string) => ({ type: "external" as const, external: { url } });

function readExistingGame(page: PageObjectResponse): ExistingGame {
  return {
    page,
    galleryV4: checkboxProperty(page, "Galerie v4"),
    galleryV5: checkboxProperty(page, "Galerie v5"),
    dlcV3: checkboxProperty(page, "DLC v3"),
    allDlcOwned: checkboxProperty(page, "Tous les DLC possédés"),
    dlcDbId: textProperty(page, "DLC DB") || undefined,
    communityImages: checkboxProperty(page, "Communauté v1"),
    communityDbId: textProperty(page, "Community DB") || undefined,
    communityCount: numberProperty(page, "Nb objets communauté"),
    achievementsDone: checkboxProperty(page, "Succès v1"),
    achievementsDbId: textProperty(page, "Succès DB") || undefined,
    achievementsUnlocked: numberProperty(page, "Succès débloqués"),
    achievementsTotal: numberProperty(page, "Total succès"),
  };
}

/* eslint-disable-next-line @typescript-eslint/no-explicit-any */
type Properties = Record<string, any>;

const updateProperties = (notion: Client, pageId: string, properties: Properties) =>
  notionRetry(() => notion.pages.update({ page_id: pageId, properties }));

/** Inline DLC table: created once the game has DLC, then refreshed on every sync. Returns the markers to record on the page. */
async function syncDlcTable(
  notion: Client,
  pageId: string,
  appId: number,
  dlcItems: DlcItem[],
  existing: ExistingGame | undefined,
  includeDlcDb: boolean,
  priceFormat: string
): Promise<Properties> {
  const hasTable = !!existing?.galleryV5 && !!existing.dlcDbId;
  if (dlcItems.length === 0 || !(includeDlcDb || hasTable)) return {};
  try {
    const dbId = await syncGameDlcDatabase(notion, pageId, dlcItems, existing?.dlcDbId, priceFormat);
    return !existing?.galleryV5 || dbId !== existing.dlcDbId
      ? { "Galerie v5": { checkbox: true }, "DLC DB": richText(dbId) }
      : {};
  } catch (err) {
    syncLog(`[DLC] appId=${appId} - erreur : ${String(err)}`);
    return {};
  }
}

/**
 * Inline achievements table; skipped while the counters and the table are already in step.
 * `written` tells whether the table was (re)built.
 */
async function syncAchievementsTable(
  notion: Client,
  pageId: string,
  appId: number,
  ach: GameAchievements | undefined,
  existing: ExistingGame | undefined,
  enabled: boolean
): Promise<{ written: boolean; markers: Properties }> {
  if (!enabled || !ach || ach.entries.length === 0) return { written: false, markers: {} };

  const upToDate =
    !!existing &&
    existing.achievementsDone &&
    !!existing.achievementsDbId &&
    existing.achievementsUnlocked === ach.unlocked &&
    existing.achievementsTotal === ach.total;
  if (upToDate) return { written: false, markers: {} };

  try {
    const dbId = await syncGameAchievementsDatabase(notion, pageId, ach, existing?.achievementsDbId);
    syncLog(`[Succès] appId=${appId} - ${ach.unlocked}/${ach.total}`);
    return { written: true, markers: { "Succès v1": { checkbox: true }, "Succès DB": richText(dbId) } };
  } catch (err) {
    syncLog(`[Succès] appId=${appId} - erreur : ${String(err)}`);
    return { written: true, markers: {} };
  }
}

/** Community item images (appended once) and optional inline table. `upToDate` is true when nothing had to be written. */
async function syncCommunitySection(
  notion: Client,
  pageId: string,
  appId: number,
  items: CommunityItem[],
  existing: ExistingGame | undefined,
  includeDb: boolean
): Promise<{ upToDate: boolean; markers: Properties }> {
  if (items.length === 0) return { upToDate: true, markers: {} };

  let imagesDone = !!existing?.communityImages;
  if (!imagesDone) {
    try {
      const blocks = buildCommunityItemBlocks(items);
      for (let i = 0; i < blocks.length; i += 100) {
        await notionRetry(
          () => notion.blocks.children.append({ block_id: pageId, children: blocks.slice(i, i + 100) }),
          { write: true }
        );
      }
      imagesDone = true;
    } catch (err) {
      syncLog(`[Community] appId=${appId} - erreur blocs : ${String(err)}`);
    }
  }

  // Items are static: only rewrite when their number changed
  const upToDate =
    imagesDone && (!includeDb || !!existing?.communityDbId) && existing?.communityCount === items.length;
  if (upToDate) return { upToDate: true, markers: {} };

  try {
    const dbId = includeDb ? await syncGameCommunityDatabase(notion, pageId, items, existing?.communityDbId) : undefined;
    return {
      upToDate: false,
      markers: {
        ...(imagesDone ? { "Communauté v1": { checkbox: true } } : {}),
        "Communauté v2": { checkbox: true },
        "Nb objets communauté": { number: items.length },
        ...(dbId ? { "Community DB": richText(dbId) } : {}),
      },
    };
  } catch (err) {
    syncLog(`[Community] appId=${appId} - erreur : ${String(err)}`);
    return { upToDate: false, markers: {} };
  }
}

/** Creates or refreshes the Library page of every owned game. Returns the number of games handled. */
export async function syncGames(
  notion: Client,
  dbId: string,
  ownedGames: OwnedGame[],
  ctx: LibraryContext,
  opts: LibraryOptions,
  onProgress: (msg: string) => void
): Promise<number> {
  onProgress("Lecture des entrées existantes...");
  const existingByAppId = new Map<number, ExistingGame>();
  for (const page of await fetchAllDatabasePages(notion, dbId)) {
    const appId = numberProperty(page, "App ID");
    if (appId !== undefined) existingByAppId.set(appId, readExistingGame(page));
  }
  onProgress(`${existingByAppId.size} existants · ${ownedGames.length} total - mise à jour...`);

  const ownedAppIds = new Set(ownedGames.map((g) => g.appid));

  let synced = 0;
  let skipped = 0;
  await batchProcess(ownedGames, 5, 1200, async (game) => {
    // Out of time: leave this game for the next run (nothing is written, so the batch does not wait)
    if (opts.deadline !== undefined && Date.now() > opts.deadline) {
      opts.onDeadline?.();
      return false;
    }
    const existing = existingByAppId.get(game.appid);
    const ach = ctx.achievements.get(game.appid);
    const store = ctx.storeDetails.get(game.appid);
    const communityItems = ctx.community.get(game.appid) ?? [];
    // The store item is already loaded (in the configured language): no extra lookup per game
    const images = await getGameImages(game.appid, {
      iconHash: game.img_icon_url || undefined,
      storeItem: ctx.storeExtras.items.get(game.appid) ?? null,
    });
    const dlcItems = buildDlcItems({
      gameAppId: game.appid,
      store,
      ownedAppIds,
      allOwned: existing?.allDlcOwned ?? false,
      storeDetails: ctx.storeDetails,
      dlcDetails: ctx.dlcDetails,
    });
    const properties = buildGameProperties(
      game,
      images,
      ctx.recentByAppId.get(game.appid),
      ach,
      store,
      ctx.playerCounts.get(game.appid),
      ctx.steamapisDetails.get(game.appid),
      ctx.storeExtras
    );
    const coverUrl = resolveCoverUrl(opts.coverImageType, game.appid, images, store);

    let pageId: string;
    let pageUnchanged = false;
    let galleryMarkers: Properties = {};

    if (existing) {
      pageId = existing.page.id;
      // Most games are unchanged between two syncs: skip the write entirely
      pageUnchanged = isPageUnchanged(existing.page, properties, coverUrl);
      if (pageUnchanged) skipped++;
      else {
        await notionRetry(() =>
          notion.pages.update({ page_id: pageId, properties, cover: external(coverUrl) })
        );
      }
      if (!existing.galleryV4) {
        await replaceGalleryBlocks(notion, pageId, images, store);
        galleryMarkers = GALLERY_MARKERS;
      }
    } else {
      const created = await notionRetry(
        () =>
          notion.pages.create({
            parent: { type: "data_source_id", data_source_id: dbId },
            cover: external(coverUrl),
            ...(images.icon ? { icon: external(images.icon) } : {}),
            properties: { ...properties, ...GALLERY_MARKERS, ...DLC_LIST_REMOVED },
            children: buildGameImageBlocks(images, store),
          }),
        { write: true }
      );
      pageId = created.id;
    }

    // Older versions also listed the DLC in the page body, which duplicated the DLC table
    let listMarkers: Properties = {};
    let listRemoved = false;
    if (existing && !existing.dlcV3 && dlcItems.length > 0) {
      try {
        listRemoved = await removeLegacyDlcList(notion, pageId);
        listMarkers = DLC_LIST_REMOVED;
      } catch (err) {
        syncLog(`[DLC] appId=${game.appid} - erreur nettoyage : ${String(err)}`);
      }
    }

    const dlcMarkers = await syncDlcTable(notion, pageId, game.appid, dlcItems, existing, opts.includeDlcDb, opts.priceFormat);

    const achievements = await syncAchievementsTable(
      notion, pageId, game.appid, ach, existing, opts.achievementsInGamePages
    );
    const community = await syncCommunitySection(
      notion, pageId, game.appid, communityItems, existing, opts.includeCommunityDb
    );

    // One write records every marker of this page
    const markers = { ...galleryMarkers, ...listMarkers, ...dlcMarkers, ...achievements.markers, ...community.markers };
    if (Object.keys(markers).length > 0) await updateProperties(notion, pageId, markers);

    synced++;
    const note = achievements.written
      ? `tableau des succès : ${game.name}`
      : listRemoved
        ? `liste des DLC retirée : ${game.name}`
        : "";
    if (synced % 25 === 0 || note) {
      onProgress(`${synced}/${ownedGames.length} jeux synchronisés${note ? ` (${note})` : ""}...`);
    }

    // Nothing written: let the batch continue without waiting
    const idle =
      !!existing && pageUnchanged && existing.galleryV4 && !achievements.written && dlcItems.length === 0 && community.upToDate;
    return !idle;
  });

  if (skipped > 0) syncLog(`[Game] ${skipped} jeux inchangés (écriture Notion ignorée)`);
  return synced;
}
