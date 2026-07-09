/**
 * Steam → Notion synchronisation engine.
 *
 * Creates (or updates) the following structure in the user's Notion workspace:
 *
 *   🎮 Steam Sync Notion            ← main page
 *   ├── 👤 Profil Steam             ← page with stats blocks
 *   ├── 📚 Bibliothèque Steam       ← database: one row per owned game
 *   ├── 🏆 Succès                   ← database: achievements (recent games)
 *   ├── 📋 Liste de souhaits        ← database: wishlist
 *   ├── 👥 Amis                     ← database: friends list
 *   ├── 🏅 Badges Steam             ← database: badges + trading cards
 *   ├── 🎒 Inventaire Steam         ← database: community inventory items
 *   ├── 🔧 Workshop Steam           ← database: published workshop items
 *   ├── 👥 Groupes Steam            ← database: Steam groups membership
 *   └── 📊 Statistiques             ← database: per-game in-game stats
 */

import { Client } from "@notionhq/client";
import type {
  BlockObjectRequest,
  CreatePageParameters,
  PageObjectResponse,
} from "@notionhq/client/build/src/api-endpoints";

import {
  getOwnedGames,
  getRecentlyPlayedGames,
  getSteamLevel,
  getFriendCount,
  getPlayerBans,
  getPlayerAchievements,
  getGameAchievementSchema,
  getGlobalAchievementPercentages,
  getPlayerBadges,
  getBulkAppDetails,
  getFriendList,
  getWishlist,
  getWorkshopItems,
  getWorkshopItemUrl,
  getInventoryItems,
  getPlayerSummaries,
  getPersonaStateLabel,
  getGameHeroImageUrl,
  getGameHeaderImageUrl,
  getGameCapsuleImageUrl,
  getStorePage,
  getGameIconUrl,
  getBadgeAssetInfoBatch,
  getBadgeIconCdnUrl,
  getTradingCardsForApp,
  minutesToHours,
  getPlayerGroups,
  getCurrentPlayerCount,
  getUserStatsForGame,
  getDlcForApps,
  getBulkCommunityItems,
  COMMUNITY_ITEM_TYPE_LABEL,
  type OwnedGame,
  type RecentlyPlayedGame,
  type AppDetails,
  type PlayerBadge,
  type PlayerBadgesData,
  type SteamFriend,
  type WishlistItem,
  type InventoryItem,
  type WorkshopItem,
  type SteamPlayerSummary,
  type BadgeAssetInfo,
  type TradingCard,
  type GameStatEntry,
  type DlcDetail,
  type CommunityItem,
} from "@/lib/steam/api";

import {
  hasSteamapisKey,
  getBulkSteamapisAppDetails,
  getSteamapisGroups,
  getSteamapisStats,
  type SteamapisAppDetails,
} from "@/lib/steam/steamapis";

import type { SteamProfile } from "@/lib/steam/openid";
import { initSyncLog, closeSyncLog, syncLog } from "@/lib/logger";
import {
  DEFAULT_NOTION_SYNC_CONFIG,
  type NotionSyncConfig,
} from "@/lib/notionConfig";

// ─── Public types ─────────────────────────────────────────────────────────────

export interface SyncOptions {
  notionToken: string;
  steamId: string;
  steamProfile: SteamProfile;
  /** Page IDs persisted from a previous sync (for fast update path). */
  existingPageId?: string;
  existingLibraryDbId?: string;
  existingAchievementsDbId?: string;
  existingProfilePageId?: string;
  existingWishlistDbId?: string;
  existingFriendsDbId?: string;
  existingBadgesDbId?: string;
  existingInventoryDbId?: string;
  existingWorkshopDbId?: string;
  existingGroupsDbId?: string;
  existingStatsDbId?: string;
  existingCommunityItemsDbId?: string;
  onProgress?: (message: string) => void;
  /** Per-user sync configuration. Falls back to DEFAULT_NOTION_SYNC_CONFIG when absent. */
  config?: NotionSyncConfig;
}

export interface SyncResult {
  success: boolean;
  pageId?: string;
  pageUrl?: string;
  libraryDbId?: string;
  achievementsDbId?: string;
  wishlistDbId?: string;
  friendsDbId?: string;
  badgesDbId?: string;
  inventoryDbId?: string;
  workshopDbId?: string;
  groupsDbId?: string;
  statsDbId?: string;
  profilePageId?: string;
  gamesCount?: number;
  achievementsCount?: number;
  wishlistCount?: number;
  friendsCount?: number;
  badgesCount?: number;
  inventoryCount?: number;
  workshopCount?: number;
  groupsCount?: number;
  statsCount?: number;
  communityItemsCount?: number;
  communityItemsDbId?: string;
  error?: string;
}

// ─── Main export ──────────────────────────────────────────────────────────────

export async function syncSteamToNotion(
  options: SyncOptions
): Promise<SyncResult> {
  const {
    notionToken,
    steamId,
    steamProfile,
    existingPageId,
    existingLibraryDbId,
    existingAchievementsDbId,
    existingProfilePageId,
    existingWishlistDbId,
    existingFriendsDbId,
    existingBadgesDbId,
    existingInventoryDbId,
    existingWorkshopDbId,
    existingGroupsDbId,
    existingStatsDbId,
    existingCommunityItemsDbId,
    onProgress,
  } = options;

  /** Effective configuration — merge with defaults so every field is present. */
  const cfg: NotionSyncConfig = {
    library:      { ...DEFAULT_NOTION_SYNC_CONFIG.library,      ...(options.config?.library      ?? {}) },
    achievements: { ...DEFAULT_NOTION_SYNC_CONFIG.achievements, ...(options.config?.achievements ?? {}) },
    profile:      { ...DEFAULT_NOTION_SYNC_CONFIG.profile,      ...(options.config?.profile      ?? {}) },
    wishlist:     { ...DEFAULT_NOTION_SYNC_CONFIG.wishlist,      ...(options.config?.wishlist     ?? {}) },
    friends:      { ...DEFAULT_NOTION_SYNC_CONFIG.friends,      ...(options.config?.friends      ?? {}) },
    badges:       { ...DEFAULT_NOTION_SYNC_CONFIG.badges,       ...(options.config?.badges       ?? {}) },
    inventory:    { ...DEFAULT_NOTION_SYNC_CONFIG.inventory,    ...(options.config?.inventory    ?? {}) },
    workshop:     { ...DEFAULT_NOTION_SYNC_CONFIG.workshop,     ...(options.config?.workshop     ?? {}) },
    groups:         { ...DEFAULT_NOTION_SYNC_CONFIG.groups,       ...(options.config?.groups       ?? {}) },
    stats:          { ...DEFAULT_NOTION_SYNC_CONFIG.stats,        ...(options.config?.stats        ?? {}) },
    communityItems: { ...DEFAULT_NOTION_SYNC_CONFIG.communityItems, ...(options.config?.communityItems ?? {}) },
  };

  const notion = new Client({ auth: notionToken });
  const logPath = initSyncLog();
  syncLog(`SteamID: ${steamId} | Notion token: ${notionToken.slice(0, 8)}...`);
  const report = (msg: string) => {
    syncLog(`[Progress] ${msg}`);
    onProgress?.(msg);
  };

  try {
    // ── Step 1: Core Steam data + wishlist (parallel) ──────────────────────
    report("Récupération des données Steam...");
    const [ownedGames, recentGames, steamLevel, friendCount, bans, wishlist] =
      await Promise.all([
        getOwnedGames(steamId),
        getRecentlyPlayedGames(steamId),
        getSteamLevel(steamId),
        getFriendCount(steamId),
        getPlayerBans(steamId),
        cfg.wishlist.enabled ? getWishlist(steamId) : Promise.resolve([]),
      ]);

    report(
      `${ownedGames.length} jeux · ${recentGames.length} récents · Niveau ${steamLevel}`
    );

    const recentByAppId = new Map(recentGames.map((g) => [g.appid, g]));

    // ── Step 2: Bulk Store API — only needed for library and/or wishlist ──
    const needsStoreData = cfg.library.enabled || cfg.wishlist.enabled;
    const storeDetailsMap = new Map<number, AppDetails>();
    if (needsStoreData) {
      report("Récupération des métadonnées Store (tous les jeux)...");
      const allAppIds = [
        ...new Set([
          ...(cfg.library.enabled ? ownedGames.map((g) => g.appid) : []),
          ...(cfg.wishlist.enabled ? wishlist.map((w) => w.appid) : []),
        ]),
      ];
      const fetched = await getBulkAppDetails(allAppIds);
      fetched.forEach((v, k) => storeDetailsMap.set(k, v));
      report(`Métadonnées récupérées pour ${storeDetailsMap.size}/${allAppIds.length} jeux (log: ${logPath}).`);
      syncLog(`[StoreMap] Jeux avec header_image: ${[...storeDetailsMap.values()].filter(d => d.header_image).length}/${storeDetailsMap.size}`);
    }

    // ── Step 2b: Enriched app details via steamapis.com (library only) ─────
    const thirtyDaysAgo = Math.floor(Date.now() / 1000) - 30 * 24 * 3600;
    const steamapisAppIds = cfg.library.enabled && hasSteamapisKey()
      ? [
          ...new Set([
            ...recentGames.map((g) => g.appid),
            ...ownedGames
              .filter((g) => g.rtime_last_played && g.rtime_last_played > thirtyDaysAgo)
              .map((g) => g.appid),
          ]),
        ].slice(0, 50)
      : [];
    const steamapisDetailsMap =
      steamapisAppIds.length > 0
        ? await getBulkSteamapisAppDetails(steamapisAppIds)
        : new Map<number, SteamapisAppDetails>();
    if (cfg.library.enabled && hasSteamapisKey() && steamapisDetailsMap.size > 0) {
      report(`Données enrichies steamapis.com pour ${steamapisDetailsMap.size} jeux.`);
    }

    // ── Step 2c: Current player counts (library only) ─────────────────────
    const playerCountMap = new Map<number, number>();
    if (cfg.library.enabled && recentGames.length > 0) {
      report("Récupération du nombre de joueurs actuels...");
      const counts = await Promise.all(
        recentGames.map((g) => getCurrentPlayerCount(g.appid).catch(() => 0))
      );
      recentGames.forEach((g, i) => {
        if (counts[i] > 0) playerCountMap.set(g.appid, counts[i]);
      });
    }

    // ── Step 3: Achievements for played games with stats ─────────────────
    const maxAchievementGames = cfg.achievements.mode === "all" ? 200 : 50;
    const gamesWithStats = cfg.achievements.enabled
      ? ownedGames
          .filter((g) => g.has_community_visible_stats && g.playtime_forever > 0)
          .sort((a, b) => (b.rtime_last_played ?? 0) - (a.rtime_last_played ?? 0))
          .slice(0, maxAchievementGames)
      : [];

    if (cfg.achievements.enabled) {
      report(`Récupération des succès pour ${gamesWithStats.length} jeux...`);
    }
    const achievementsMap = cfg.achievements.enabled
      ? await fetchAchievementsForGames(steamId, gamesWithStats, (msg) => report(msg))
      : new Map<number, { unlocked: number; total: number; entries: AchievementEntry[] }>();

    // ── Step 3b: DLC details via IStoreBrowseService ─────────────────────────
    const gamesWithDlcIds =
      cfg.library.enabled && cfg.library.includeDLC
        ? ownedGames
            .filter((g) => (storeDetailsMap.get(g.appid)?.dlc?.length ?? 0) > 0)
            .map((g) => g.appid)
        : [];
    let dlcDetailsMap = new Map<number, DlcDetail[]>();
    if (gamesWithDlcIds.length > 0) {
      report(`Récupération des DLC pour ${gamesWithDlcIds.length} jeux...`);
      dlcDetailsMap = await getDlcForApps(gamesWithDlcIds);
      report(`DLC récupérés pour ${dlcDetailsMap.size} jeux.`);
    }

    // ── Step 3c: Community items for library game pages ───────────────────────
    const communityMapForLibrary = new Map<number, CommunityItem[]>();
    if (cfg.library.enabled && cfg.library.includeCommunityItems) {
      const appIdsForCommunity = ownedGames
        .filter((g) => g.playtime_forever > 0)
        .sort((a, b) => b.playtime_forever - a.playtime_forever)
        .slice(0, cfg.communityItems.maxGames)
        .map((g) => g.appid);
      if (appIdsForCommunity.length > 0) {
        report(`Récupération des objets de communauté pour ${appIdsForCommunity.length} jeux...`);
        const fetched = await getBulkCommunityItems(appIdsForCommunity, (msg) => report(msg));
        fetched.forEach((v, k) => communityMapForLibrary.set(k, v));
        const total = [...communityMapForLibrary.values()].flat().length;
        report(`${total} objets de communauté pour ${communityMapForLibrary.size} jeux.`);
      }
    }

    // ── Step 4: Badges, friends, groups, workshop (parallel) ───────────────
    report("Récupération badges, amis, groupes, workshop...");
    const [playerBadges, rawFriends, workshopItems, groups] =
      await Promise.all([
        cfg.badges.enabled   ? getPlayerBadges(steamId)  : Promise.resolve(null),
        cfg.friends.enabled  ? getFriendList(steamId)    : Promise.resolve([]),
        cfg.workshop.enabled ? getWorkshopItems(steamId) : Promise.resolve([]),
        cfg.groups.enabled
          ? (hasSteamapisKey() ? getSteamapisGroups(steamId) : getPlayerGroups(steamId))
          : Promise.resolve([]),
      ]);

    // ── Step 4b: Inventory (separate — has its own pagination + rate limit) ─
    let inventoryItems: Awaited<ReturnType<typeof getInventoryItems>> = [];
    if (cfg.inventory.enabled) {
      report("Récupération de l'inventaire Steam...");
      inventoryItems = await getInventoryItems(steamId);
      if (inventoryItems.length > 0) {
        report(`${inventoryItems.length} objet(s) trouvé(s) dans l'inventaire.`);
      } else {
        report("Inventaire vide ou privé — ignoré.");
      }
    }

    // ── Step 4c: In-game stats for recently played games ──────────────────
    const statsData: Array<{
      gameName: string;
      appId: number;
      stats: GameStatEntry[];
    }> = [];
    if (cfg.stats.enabled) {
    const recentWithStats = recentGames.filter(
      (g) => g.has_community_visible_stats
    );
    if (recentWithStats.length > 0) {
      report(
        `Récupération des statistiques in-game pour ${recentWithStats.length} jeux...`
      );
      await batchProcess(
        recentWithStats.slice(0, 20),
        3,
        600,
        async (g) => {
          try {
            const data = await getUserStatsForGame(steamId, g.appid);
            if (data?.stats && data.stats.length > 0) {
              statsData.push({
                gameName: data.gameName,
                appId: g.appid,
                stats: data.stats,
              });
            }
          } catch {
            // Non-critical — stats may be private or unavailable
          }
        }
      );
      if (statsData.length > 0) {
        report(`Statistiques récupérées pour ${statsData.length} jeux.`);
      }
    }
    } // end cfg.stats.enabled

    if (groups.length > 0) report(`${groups.length} groupes Steam récupérés.`);

    // Enrich up to 200 friends with profile summaries
    const friends = await enrichFriends(rawFriends.slice(0, 200));
    if (friends.length > 0) report(`${friends.length} amis récupérés.`);

    // ── Step 5: Notion scaffolding ─────────────────────────────────────────
    report("Préparation de la structure Notion...");
    const mainPage = await findOrCreateMainPage(notion, existingPageId);

    const db = (enabled: boolean, existing: string | undefined, title: string, schema: Record<string, unknown>) =>
      enabled
        ? findOrCreateDatabase(notion, mainPage.id, existing, title, schema)
        : Promise.resolve(existing ?? "");

    const [libraryDbId, achievementsDbId, wishlistDbId, friendsDbId, badgesDbId, inventoryDbId, workshopDbId, groupsDbId, statsDbId, communityItemsDbId] =
      await Promise.all([
        db(cfg.library.enabled,        existingLibraryDbId,        "Bibliothèque Steam",          buildLibraryDbSchema()),
        db(cfg.achievements.enabled,   existingAchievementsDbId,   "Succès",                      buildAchievementsDbSchema()),
        db(cfg.wishlist.enabled,       existingWishlistDbId,       "Liste de souhaits",           buildWishlistDbSchema()),
        db(cfg.friends.enabled,        existingFriendsDbId,        "Amis",                        buildFriendsDbSchema()),
        db(cfg.badges.enabled,         existingBadgesDbId,         "Badges Steam",                buildBadgesDbSchema()),
        db(cfg.inventory.enabled,      existingInventoryDbId,      "Inventaire Steam",            buildInventoryDbSchema()),
        db(cfg.workshop.enabled,       existingWorkshopDbId,       "Workshop Steam",              buildWorkshopDbSchema()),
        db(cfg.groups.enabled,         existingGroupsDbId,         "Groupes Steam",               buildGroupsDbSchema()),
        db(cfg.stats.enabled,          existingStatsDbId,          "Statistiques",                buildStatsDbSchema()),
        db(cfg.communityItems.enabled, existingCommunityItemsDbId, "Objets de Communauté Steam",  buildCommunityItemsDbSchema()),
      ]);

    // ── Step 6: Sync library ───────────────────────────────────────────────
    let gamesCount = 0;
    if (cfg.library.enabled) {
      report("Synchronisation de la bibliothèque...");
      gamesCount = await syncGames(
        notion,
        libraryDbId,
        ownedGames,
        recentByAppId,
        achievementsMap,
        storeDetailsMap,
        playerCountMap,
        steamapisDetailsMap,
        dlcDetailsMap,
        communityMapForLibrary,
        cfg.library.coverImageType,
        (msg) => report(msg)
      );
    }

    // ── Step 7: Sync achievements ──────────────────────────────────────────
    let achievementsCount = 0;
    if (cfg.achievements.enabled) {
      report("Synchronisation des succès...");
      achievementsCount = await syncAchievements(
        notion,
        achievementsDbId,
        achievementsMap,
        (msg) => report(msg)
      );
    }

    // ── Step 8: Sync wishlist ──────────────────────────────────────────────
    let wishlistCount = 0;
    if (cfg.wishlist.enabled && wishlist.length > 0) {
      report(
        `Synchronisation de la liste de souhaits (${wishlist.length} jeux)...`
      );
      wishlistCount = await syncWishlist(
        notion,
        wishlistDbId,
        wishlist,
        storeDetailsMap,
        (msg) => report(msg)
      );
    }

    // ── Step 9: Sync friends ───────────────────────────────────────────────
    let friendsCount = 0;
    if (cfg.friends.enabled && friends.length > 0) {
      report(`Synchronisation des amis (${friends.length})...`);
      friendsCount = await syncFriends(
        notion,
        friendsDbId,
        friends,
        (msg) => report(msg)
      );
    }

    // ── Step 10: Sync badges ───────────────────────────────────────────────
    let badgesCount = 0;
    if (cfg.badges.enabled && playerBadges && playerBadges.badges.length > 0) {
      report(`Synchronisation des badges (${playerBadges.badges.length})...`);
      const gameNameMap = new Map<number, string>([
        ...ownedGames.map((g): [number, string] => [g.appid, g.name]),
      ]);
      const gameIconMap = new Map<number, string>(
        ownedGames
          .filter((g) => !!g.img_icon_url)
          .map((g) => [g.appid, g.img_icon_url])
      );
      badgesCount = await syncBadges(
        notion,
        badgesDbId,
        playerBadges.badges,
        gameNameMap,
        gameIconMap,
        inventoryItems,
        (msg) => report(msg)
      );
    }

    // ── Step 11: Sync inventory ────────────────────────────────────────────
    let inventoryCount = 0;
    if (cfg.inventory.enabled && inventoryItems.length > 0) {
      report(`Synchronisation de l'inventaire (${inventoryItems.length} objets)...`);
      inventoryCount = await syncInventory(
        notion,
        inventoryDbId,
        inventoryItems,
        (msg) => report(msg)
      );
    }

    // ── Step 12: Sync workshop ─────────────────────────────────────────────
    let workshopSyncCount = 0;
    if (cfg.workshop.enabled && workshopItems.length > 0) {
      report(`Synchronisation du Workshop (${workshopItems.length} éléments)...`);
      workshopSyncCount = await syncWorkshop(
        notion,
        workshopDbId,
        workshopItems,
        (msg) => report(msg)
      );
    }

    // ── Step 14: Sync groups ───────────────────────────────────────────────
    let groupsCount = 0;
    if (cfg.groups.enabled && groups.length > 0) {
      report(`Synchronisation des groupes Steam (${groups.length})...`);
      groupsCount = await syncGroups(notion, groupsDbId, groups, (msg) =>
        report(msg)
      );
    }

    // ── Step 15: Sync in-game stats ────────────────────────────────────────
    let statsCount = 0;
    if (cfg.stats.enabled && statsData.length > 0) {
      report(`Synchronisation des statistiques (${statsData.length} jeux)...`);
      statsCount = await syncStats(
        notion,
        statsDbId,
        statsData,
        (msg) => report(msg)
      );
    }

    // ── Step 16: Community items database (separate "Objets de Communauté Steam" DB) ─
    let communityItemsCount = 0;
    if (cfg.communityItems.enabled && communityMapForLibrary.size > 0) {
      const gameNameMap = new Map(ownedGames.map((g) => [g.appid, g.name]));
      const totalItems = [...communityMapForLibrary.values()].flat().length;
      report(`Synchronisation de ${totalItems} objets de communauté dans la base...`);
      communityItemsCount = await syncCommunityItems(
        notion,
        communityItemsDbId,
        communityMapForLibrary,
        gameNameMap,
        (msg) => report(msg)
      );
    } else if (cfg.communityItems.enabled) {
      // communityItems enabled but library.includeCommunityItems is off — fetch now
      const appIds = ownedGames
        .filter((g) => g.playtime_forever > 0)
        .sort((a, b) => b.playtime_forever - a.playtime_forever)
        .slice(0, cfg.communityItems.maxGames)
        .map((g) => g.appid);
      if (appIds.length > 0) {
        report(`Récupération des objets de communauté pour la base (${appIds.length} jeux)...`);
        const communityMap = await getBulkCommunityItems(appIds, (msg) => report(msg));
        const gameNameMap = new Map(ownedGames.map((g) => [g.appid, g.name]));
        communityItemsCount = await syncCommunityItems(
          notion,
          communityItemsDbId,
          communityMap,
          gameNameMap,
          (msg) => report(msg)
        );
      }
    }

    // ── Step 13: Profile page ──────────────────────────────────────────────
    let profilePageId = existingProfilePageId;
    if (cfg.profile.enabled) {
      report("Mise à jour du profil...");
      profilePageId = await findOrCreateProfilePage(
        notion,
        mainPage.id,
        existingProfilePageId
      );
      await updateProfilePage(notion, profilePageId, {
        profile: steamProfile,
        steamLevel,
        friendCount,
        bans,
        ownedGames,
        recentGames,
        playerBadges,
        wishlistCount: wishlist.length,
        workshopCount: workshopItems.length,
        groupsCount: groups.length,
      });
    } // end cfg.profile.enabled

    report(
      `Terminé ! ${gamesCount} jeux · ${achievementsCount} succès · ${wishlistCount} souhaits · ${friendsCount} amis · ${badgesCount} badges · ${inventoryCount} objets · ${workshopSyncCount} workshop · ${groupsCount} groupes · ${statsCount} stats · ${communityItemsCount} objets communauté`
    );

    closeSyncLog();
    return {
      success: true,
      pageId: mainPage.id,
      pageUrl: mainPage.url,
      libraryDbId,
      achievementsDbId,
      wishlistDbId,
      friendsDbId,
      badgesDbId,
      inventoryDbId,
      workshopDbId,
      groupsDbId,
      statsDbId,
      communityItemsDbId,
      profilePageId,
      gamesCount,
      achievementsCount,
      wishlistCount,
      friendsCount,
      badgesCount,
      inventoryCount,
      workshopCount: workshopSyncCount,
      groupsCount,
      statsCount,
      communityItemsCount,
    };
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Erreur inconnue lors du sync";
    syncLog(`[ERREUR] ${message}`);
    closeSyncLog();
    return { success: false, error: message };
  }
}

// ─── Cover image URL resolver ─────────────────────────────────────────────────

function resolveCoverUrl(
  type: import("@/lib/notionConfig").CoverImageType,
  appId: number,
  storeDetails?: AppDetails,
  iconHash?: string
): string {
  switch (type) {
    case "header":
      return storeDetails?.header_image ?? getGameHeaderImageUrl(appId);
    case "capsule":
      return getGameCapsuleImageUrl(appId);
    case "hero":
      // hero image (library_hero.jpg) — fall back to header if unavailable
      return storeDetails?.header_image ?? getGameHeroImageUrl(appId);
    case "icon":
      return iconHash ? getGameIconUrl(appId, iconHash) : getGameHeaderImageUrl(appId);
    default:
      return storeDetails?.header_image ?? getGameHeaderImageUrl(appId);
  }
}

// ─── Page / database scaffolding ─────────────────────────────────────────────

async function findOrCreateMainPage(
  notion: Client,
  existingId?: string
): Promise<{ id: string; url: string }> {
  // Try stored ID first
  if (existingId) {
    try {
      const page = (await notion.pages.retrieve({
        page_id: existingId,
      })) as PageObjectResponse;
      if (!page.archived) return { id: page.id, url: page.url };
    } catch {
      // Page not found or inaccessible — fall through
    }
  }

  // Search for an existing "Steam Sync Notion" page
  const search = await notion.search({
    query: "Steam Sync Notion",
    filter: { property: "object", value: "page" },
  });
  for (const result of search.results) {
    if (result.object !== "page") continue;
    const p = result as PageObjectResponse;
    if (p.archived) continue;
    const titleProp = Object.values(p.properties).find(
      (prop) => prop.type === "title"
    );
    if (titleProp?.type === "title") {
      const text = titleProp.title.map((t) => t.plain_text).join("");
      // match with or without legacy emoji prefix
      if (text.includes("Steam Sync Notion")) {
        return { id: p.id, url: p.url };
      }
    }
  }

  // Create the page — try workspace level, fall back to first accessible page
  const pageParams = {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    parent: { type: "workspace", workspace: true } as any,
    properties: {
      title: {
        title: [{ type: "text", text: { content: "Steam Sync Notion" } }],
      },
    },
  } satisfies Omit<CreatePageParameters, "parent"> & { parent: unknown };

  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const page = (await notion.pages.create(pageParams as any)) as PageObjectResponse;
    return { id: page.id, url: page.url };
  } catch {
    // Not authorized to create at workspace level — use first accessible page
    const fallback = await notion.search({
      filter: { property: "object", value: "page" },
    });
    const parent = fallback.results.find(
      (r) => r.object === "page" && !(r as PageObjectResponse).archived
    ) as PageObjectResponse | undefined;

    if (!parent) {
      throw new Error(
        "Aucune page Notion accessible. Lors de la connexion Notion, accordez l'accès à au moins une page ou à l'intégralité de l'espace de travail."
      );
    }

    const page = (await notion.pages.create({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ...(pageParams as any),
      parent: { type: "page_id", page_id: parent.id },
    })) as PageObjectResponse;
    return { id: page.id, url: page.url };
  }
}

async function findOrCreateDatabase(
  notion: Client,
  parentPageId: string,
  existingId: string | undefined,
  title: string,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  properties: Record<string, any>
): Promise<string> {
  // Try stored ID — it may be a data source ID (recent syncs) or a database
  // container ID (older syncs).  Check both.
  if (existingId) {
    // Case A: existingId is already a data source ID (most recent syncs)
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const ds = await notion.dataSources.retrieve({ data_source_id: existingId }) as any;
      if (!ds.archived && !ds.in_trash) {
        await addMissingDatabaseProperties(notion, ds.id, properties);
        return ds.id;
      }
    } catch {
      // not a valid data source ID — try as database container ID below
    }

    // Case B: existingId is a database container ID (older syncs / stale IDs)
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const db = await notion.databases.retrieve({ database_id: existingId }) as any;
      if (!db.archived && !db.in_trash) {
        const dsId: string | undefined = db.data_sources?.[0]?.id;
        if (dsId) {
          await addMissingDatabaseProperties(notion, dsId, properties);
          return dsId;
        }
        // Container exists but has no data source — fall through to create
      }
    } catch {
      // fall through
    }
  }

  // Search for existing data source under this parent
  const search = await notion.search({
    query: title,
    filter: { property: "object", value: "data_source" },
  });
  for (const result of search.results) {
    if (result.object !== "data_source") continue;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const ds = result as any;
    if (ds.archived || ds.in_trash) continue;
    if (ds.database_parent?.page_id === parentPageId) {
      const text: string =
        ds.title?.map((t: { plain_text: string }) => t.plain_text).join("") ??
        "";
      if (text.includes(title)) {
        await addMissingDatabaseProperties(notion, ds.id, properties);
        return ds.id;
      }
    }
  }

  // Create the database container, then ensure a data source with the full schema exists
  const db = await notion.databases.create({
    parent: { type: "page_id", page_id: parentPageId },
    title: [{ type: "text", text: { content: title } }],
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    initial_data_source: { properties } as any,
  });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const existingDsId: string | undefined = (db as any).data_sources?.[0]?.id;
  if (existingDsId) {
    // initial_data_source created the schema — ensure nothing is missing
    await addMissingDatabaseProperties(notion, existingDsId, properties);
    return existingDsId;
  }
  // Notion didn't auto-create a data source (initial_data_source silently ignored) —
  // create one explicitly with the full schema
  const ds = await notion.dataSources.create({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    parent: { type: "database_id", database_id: db.id } as any,
    title: [{ type: "text", text: { content: title } }],
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    properties: properties as any,
  });
  return ds.id;
}

async function findOrCreateProfilePage(
  notion: Client,
  parentPageId: string,
  existingId?: string
): Promise<string> {
  if (existingId) {
    try {
      const page = (await notion.pages.retrieve({
        page_id: existingId,
      })) as PageObjectResponse;
      if (!page.archived) return page.id;
    } catch {
      // fall through
    }
  }

  const page = (await notion.pages.create({
    parent: { type: "page_id", page_id: parentPageId },
    properties: {
      title: {
        title: [{ type: "text", text: { content: "Profil Steam" } }],
      },
    },
  })) as PageObjectResponse;
  return page.id;
}

// ─── Database schemas ─────────────────────────────────────────────────────────

function buildLibraryDbSchema() {
  return {
    Jeu: { title: {} },
    "App ID": { number: { format: "number" } },
    "Temps de jeu (h)": { number: { format: "number" } },
    "Session récente (h)": { number: { format: "number" } },
    "Windows (h)": { number: { format: "number" } },
    "Mac (h)": { number: { format: "number" } },
    "Linux (h)": { number: { format: "number" } },
    "Steam Deck (h)": { number: { format: "number" } },
    "Dernière session": { date: {} },
    "Succès débloqués": { number: { format: "number" } },
    "Total succès": { number: { format: "number" } },
    "% Succès": { number: { format: "number" } },
    "Joueurs actuels": { number: { format: "number" } },
    "Page Steam": { url: {} },
    "Site web": { url: {} },
    Statut: {
      select: {
        options: [
          { name: "Jamais joué", color: "gray" },
          { name: "Lancé", color: "yellow" },
          { name: "En cours", color: "blue" },
          { name: "Joué", color: "green" },
          { name: "Complété à 100%", color: "purple" },
        ],
      },
    },
    "Support manette": {
      select: {
        options: [
          { name: "Complet", color: "green" },
          { name: "Partiel", color: "yellow" },
          { name: "Aucun", color: "gray" },
        ],
      },
    },
    Plateformes: {
      multi_select: {
        options: [
          { name: "Windows", color: "blue" },
          { name: "Mac", color: "gray" },
          { name: "Linux", color: "orange" },
          { name: "Steam Deck", color: "default" },
        ],
      },
    },
    Genres: { multi_select: { options: [] } },
    Catégories: { multi_select: { options: [] } },
    Développeur: { rich_text: {} },
    Éditeur: { rich_text: {} },
    "Date de sortie": { date: {} },
    Metacritic: { number: { format: "number" } },
    Recommandations: { number: { format: "number" } },
    "Âge requis": { number: { format: "number" } },
    Description: { rich_text: {} },
    Gratuit: { checkbox: {} },
    "Prix (€)": { number: { format: "number" } },
    "Nombre de DLC": { number: { format: "number" } },
    "Header (URL)": { url: {} },
    "Capsule (URL)": { url: {} },
    "Portrait (URL)": { url: {} },
    Galerie: { checkbox: {} },
    "Galerie v2": { checkbox: {} },
    "Galerie v3": { checkbox: {} },
    "Galerie v4": { checkbox: {} },
    "Galerie v5": { checkbox: {} },
    "Communauté v1": { checkbox: {} },
    "Communauté v2": { checkbox: {} },
    "Nb objets communauté": { number: { format: "number" } },
    "DLC DB": { rich_text: {} },
    "Community DB": { rich_text: {} },
  };
}

function buildAchievementsDbSchema() {
  return {
    Succès: { title: {} },
    Jeu: { rich_text: {} },
    "App ID": { number: { format: "number" } },
    Description: { rich_text: {} },
    "Image (URL)": { url: {} },
    "Débloqué le": { date: {} },
    "Rareté (%)": { number: { format: "number" } },
    Débloqué: { checkbox: {} },
  };
}

function buildWishlistDbSchema() {
  return {
    Jeu: { title: {} },
    "App ID": { number: { format: "number" } },
    "Page Steam": { url: {} },
    "Site web": { url: {} },
    Genres: { multi_select: { options: [] } },
    Catégories: { multi_select: { options: [] } },
    Développeur: { rich_text: {} },
    Éditeur: { rich_text: {} },
    Description: { rich_text: {} },
    Gratuit: { checkbox: {} },
    "Prix (€)": { number: { format: "number" } },
    "Prix initial (€)": { number: { format: "number" } },
    "Remise (%)": { number: { format: "number" } },
    Metacritic: { number: { format: "number" } },
    Recommandations: { number: { format: "number" } },
    "Total succès": { number: { format: "number" } },
    "Nombre de DLC": { number: { format: "number" } },
    "Âge requis": { number: { format: "number" } },
    "Date de sortie": { date: {} },
    Plateformes: {
      multi_select: {
        options: [
          { name: "Windows", color: "blue" },
          { name: "Mac", color: "gray" },
          { name: "Linux", color: "orange" },
        ],
      },
    },
    "Support manette": {
      select: {
        options: [
          { name: "Complet", color: "green" },
          { name: "Partiel", color: "yellow" },
          { name: "Aucun", color: "gray" },
        ],
      },
    },
    "Header (URL)": { url: {} },
    "Capsule (URL)": { url: {} },
    Priorité: { number: { format: "number" } },
    "Date d'ajout": { date: {} },
  };
}

function buildFriendsDbSchema() {
  return {
    Pseudo: { title: {} },
    "Steam ID": { rich_text: {} },
    Profil: { url: {} },
    Statut: {
      select: {
        options: [
          { name: "En ligne", color: "green" },
          { name: "Hors ligne", color: "gray" },
          { name: "Occupé", color: "red" },
          { name: "Absent", color: "yellow" },
          { name: "Somnolent", color: "yellow" },
          { name: "Cherche à échanger", color: "blue" },
          { name: "Cherche à jouer", color: "blue" },
          { name: "Inconnu", color: "default" },
        ],
      },
    },
    Pays: { rich_text: {} },
    "Nom réel": { rich_text: {} },
    "Dernière connexion": { date: {} },
    "Compte créé le": { date: {} },
    "Ami depuis": { date: {} },
  };
}

function buildBadgesDbSchema() {
  return {
    Badge: { title: {} },
    "Badge ID": { number: { format: "number" } },
    "App ID": { number: { format: "number" } },
    "Page Steam": { url: {} },
    Niveau: { number: { format: "number" } },
    XP: { number: { format: "number" } },
    "Rareté": { number: { format: "number" } },
    "Image (URL)": { url: {} },
    Date: { date: {} },
    "Débloqué": { checkbox: {} },
    Foil: { checkbox: {} },
    "Cartes ajoutées": { checkbox: {} },
    Type: {
      select: {
        options: [
          { name: "Jeu", color: "blue" },
          { name: "Système", color: "gray" },
          { name: "Événement", color: "purple" },
        ],
      },
    },
  };
}

function buildInventoryDbSchema() {
  return {
    Objet: { title: {} },
    Jeu: {
      select: {
        options: [
          { name: "CS2", color: "yellow" },
          { name: "Community", color: "blue" },
          { name: "TF2", color: "red" },
          { name: "Dota 2", color: "purple" },
          { name: "Rust", color: "orange" },
          { name: "Autre", color: "default" },
        ],
      },
    },
    Type: {
      select: {
        options: [
          { name: "Trading Card", color: "blue" },
          { name: "Foil Trading Card", color: "yellow" },
          { name: "Background", color: "purple" },
          { name: "Emoticon", color: "green" },
          { name: "Profile Modifier", color: "pink" },
          { name: "Avatar Frame", color: "orange" },
          { name: "Mini-Profile Background", color: "default" },
          { name: "Weapon Skin", color: "red" },
          { name: "Knife", color: "pink" },
          { name: "Gloves", color: "brown" },
          { name: "Case", color: "gray" },
          { name: "Key", color: "yellow" },
          { name: "Sticker", color: "blue" },
          { name: "Agent", color: "green" },
          { name: "Graffiti", color: "purple" },
          { name: "Music Kit", color: "orange" },
          { name: "Autre", color: "default" },
        ],
      },
    },
    Quantité: { number: { format: "number" } },
    "Class ID": { rich_text: {} },
    "Image (URL)": { url: {} },
    Échangeable: { checkbox: {} },
    Vendable: { checkbox: {} },
  };
}

function buildWorkshopDbSchema() {
  return {
    Titre: { title: {} },
    "File ID": { rich_text: {} },
    "App ID": { number: { format: "number" } },
    "URL Workshop": { url: {} },
    "Preview (URL)": { url: {} },
    Abonnements: { number: { format: "number" } },
    Favoris: { number: { format: "number" } },
    Vues: { number: { format: "number" } },
    Tags: { multi_select: { options: [] } },
    "Créé le": { date: {} },
    "Mis à jour le": { date: {} },
  };
}

function buildGroupsDbSchema() {
  return {
    Groupe: { title: {} },
    "Groupe ID": { rich_text: {} },
    "URL Steam": { url: {} },
  };
}

function buildStatsDbSchema() {
  return {
    Stat: { title: {} },
    Jeu: { rich_text: {} },
    "App ID": { number: { format: "number" } },
    Valeur: { number: { format: "number" } },
    "Mis à jour": { date: {} },
  };
}

function buildCommunityItemsDbSchema() {
  return {
    Nom: { title: {} },
    Jeu: { rich_text: {} },
    "App ID": { number: { format: "number" } },
    Type: {
      select: {
        options: [
          { name: "Carte à échanger",        color: "blue" },
          { name: "Carte Foil",              color: "yellow" },
          { name: "Fond de profil",          color: "purple" },
          { name: "Émoticône",               color: "green" },
          { name: "Pack Booster",            color: "orange" },
          { name: "Modificateur de profil",  color: "pink" },
          { name: "Cadre d'avatar",          color: "red" },
          { name: "Sticker de chat",         color: "brown" },
          { name: "Mini fond de profil",     color: "gray" },
          { name: "Avatar animé",            color: "default" },
        ],
      },
    },
    "Image (URL)": { url: {} },
    "Lien Marché": { url: {} },
    "Page Jeu": { url: {} },
  };
}

// ─── Achievements fetching ────────────────────────────────────────────────────

interface AchievementEntry {
  apiname: string;
  displayName: string;
  description: string;
  icon: string;       // colored (unlocked) icon URL
  icongray: string;  // gray (locked) icon URL
  achieved: boolean;
  unlocktime: number;
  globalPct: number;
  gameName: string;
  appId: number;
}

async function fetchAchievementsForGames(
  steamId: string,
  games: Array<{ appid: number; name: string }>,
  onProgress: (msg: string) => void
): Promise<Map<number, { unlocked: number; total: number; entries: AchievementEntry[] }>> {
  const result = new Map<
    number,
    { unlocked: number; total: number; entries: AchievementEntry[] }
  >();

  for (const game of games) {
    onProgress(`Succès de ${game.name}...`);
    const [achievements, schema, globalPct] = await Promise.all([
      getPlayerAchievements(steamId, game.appid),
      getGameAchievementSchema(game.appid),
      getGlobalAchievementPercentages(game.appid),
    ]);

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

    const unlocked = entries.filter((e) => e.achieved).length;
    result.set(game.appid, { unlocked, total: achievements.length, entries });
  }

  return result;
}

// ─── Games sync ───────────────────────────────────────────────────────────────

async function syncGames(
  notion: Client,
  dbId: string,
  ownedGames: OwnedGame[],
  recentByAppId: Map<number, RecentlyPlayedGame>,
  achievementsMap: Map<
    number,
    { unlocked: number; total: number; entries: AchievementEntry[] }
  >,
  storeDetailsMap: Map<number, AppDetails>,
  playerCountMap: Map<number, number>,
  steamapisDetailsMap: Map<number, SteamapisAppDetails>,
  dlcDetailsMap: Map<number, DlcDetail[]>,
  communityMap: Map<number, CommunityItem[]>,
  coverImageType: import("@/lib/notionConfig").CoverImageType,
  onProgress: (msg: string) => void
): Promise<number> {
  // Fetch all existing entries to build an appId → { pageId, hasGallery, ... } map
  onProgress("Lecture des entrées existantes...");
  const existing = await fetchAllDatabasePages(notion, dbId);
  const existingByAppId = new Map<number, {
    pageId: string;
    hasGallery: boolean;
    hasGalleryV2: boolean;
    hasGalleryV3: boolean;
    hasGalleryV4: boolean;
    hasGalleryV5: boolean;
    dlcDbId?: string;
    hasCommunityImages: boolean;
    communityDbId?: string;
  }>();
  for (const page of existing) {
    const appIdProp = page.properties["App ID"];
    if (appIdProp?.type === "number" && appIdProp.number !== null) {
      const gv5 = page.properties["Galerie v5"];
      const dlcDbProp = page.properties["DLC DB"];
      const communityDbProp = page.properties["Community DB"];
      const cv1 = page.properties["Communauté v1"];
      existingByAppId.set(appIdProp.number, {
        pageId: page.id,
        hasGallery: page.properties["Galerie"]?.type === "checkbox" ? (page.properties["Galerie"] as { type: "checkbox"; checkbox: boolean }).checkbox : false,
        hasGalleryV2: page.properties["Galerie v2"]?.type === "checkbox" ? (page.properties["Galerie v2"] as { type: "checkbox"; checkbox: boolean }).checkbox : false,
        hasGalleryV3: page.properties["Galerie v3"]?.type === "checkbox" ? (page.properties["Galerie v3"] as { type: "checkbox"; checkbox: boolean }).checkbox : false,
        hasGalleryV4: page.properties["Galerie v4"]?.type === "checkbox" ? (page.properties["Galerie v4"] as { type: "checkbox"; checkbox: boolean }).checkbox : false,
        hasGalleryV5: gv5?.type === "checkbox" ? gv5.checkbox : false,
        dlcDbId:
          dlcDbProp?.type === "rich_text" && dlcDbProp.rich_text.length > 0
            ? dlcDbProp.rich_text[0].plain_text || undefined
            : undefined,
        hasCommunityImages: cv1?.type === "checkbox" ? (cv1 as { type: "checkbox"; checkbox: boolean }).checkbox : false,
        communityDbId:
          communityDbProp?.type === "rich_text" && communityDbProp.rich_text.length > 0
            ? communityDbProp.rich_text[0].plain_text || undefined
            : undefined,
      });
    }
  }

  onProgress(
    `${existingByAppId.size} existants · ${ownedGames.length} total — mise à jour...`
  );

  const ownedAppIds = new Set(ownedGames.map((g) => g.appid));

  let synced = 0;
  await batchProcess(ownedGames, 5, 1200, async (game) => {
    const existingEntry = existingByAppId.get(game.appid);
    const ach = achievementsMap.get(game.appid);
    const recent = recentByAppId.get(game.appid);
    const storeDetails = storeDetailsMap.get(game.appid);
    const playerCount = playerCountMap.get(game.appid);
    const steamapisDetails = steamapisDetailsMap.get(game.appid);

    syncLog(
      `[Game] appId=${game.appid} "${game.name}" — store=${storeDetails ? `OUI (header_image=${storeDetails.header_image ? "OUI" : "NON"})` : "ABSENT"} ` +
      `existing=${existingEntry ? `OUI (hasGallery=${existingEntry.hasGallery}, hasGalleryV2=${existingEntry.hasGalleryV2})` : "NON"}`
    );

    const properties = buildGameProperties(game, recent, ach, storeDetails, playerCount, steamapisDetails);
    // Pick cover URL based on per-user configuration
    const coverUrl = resolveCoverUrl(coverImageType, game.appid, storeDetails, game.img_icon_url);
    syncLog(`[Game] appId=${game.appid} coverUrl=${coverUrl}`);
    const iconUrl = game.img_icon_url
      ? getGameIconUrl(game.appid, game.img_icon_url)
      : null;

    const dlcItems = buildDlcItems(game.appid, storeDetails, ownedAppIds, storeDetailsMap, dlcDetailsMap);

    if (existingEntry) {
      await notionRetry(() =>
        notion.pages.update({
          page_id: existingEntry.pageId,
          properties,
          cover: { type: "external", external: { url: coverUrl } },
        })
      );
      if (!existingEntry.hasGalleryV4) {
        syncLog(`[Gallery] appId=${game.appid} — MIGRATION v4 (galerie + DLC)`);
        await replaceGalleryBlocks(notion, existingEntry.pageId, game.appid, storeDetails, game.img_icon_url, dlcItems);
        await notionRetry(() =>
          notion.pages.update({
            page_id: existingEntry.pageId,
            properties: { Galerie: { checkbox: true }, "Galerie v2": { checkbox: true }, "Galerie v3": { checkbox: true }, "Galerie v4": { checkbox: true } },
          })
        );
      } else {
        syncLog(`[Gallery] appId=${game.appid} — IGNORÉ (v4 déjà appliqué)`);
      }

      // DLC inline database (v5) — additive only, never deletes existing blocks
      if (dlcItems.length > 0 && !existingEntry.hasGalleryV5) {
        syncLog(`[DLC] appId=${game.appid} — création base DLC (${dlcItems.length} entrées)`);
        try {
          const dlcDbId = await syncGameDlcDatabase(notion, existingEntry.pageId, dlcItems, existingEntry.dlcDbId);
          await notionRetry(() =>
            notion.pages.update({
              page_id: existingEntry.pageId,
              properties: {
                "Galerie v5": { checkbox: true },
                "DLC DB": { rich_text: [{ text: { content: dlcDbId } }] },
              },
            })
          );
          syncLog(`[DLC] appId=${game.appid} — OK (dbId=${dlcDbId})`);
        } catch (err) {
          syncLog(`[DLC] appId=${game.appid} — ERREUR: ${String(err)}`);
        }
      } else if (dlcItems.length > 0 && existingEntry.hasGalleryV5 && existingEntry.dlcDbId) {
        // Already has DLC DB — just update entries
        try {
          await syncGameDlcDatabase(notion, existingEntry.pageId, dlcItems, existingEntry.dlcDbId);
          syncLog(`[DLC] appId=${game.appid} — mis à jour (${dlcItems.length} entrées)`);
        } catch (err) {
          syncLog(`[DLC] appId=${game.appid} — ERREUR mise à jour: ${String(err)}`);
        }
      }

      // Community items (existing page) ─────────────────────────────────────
      const communityItems = communityMap.get(game.appid) ?? [];
      if (communityItems.length > 0) {
        // Step A: append image blocks once (guarded by hasCommunityImages)
        if (!existingEntry.hasCommunityImages) {
          const blocks = buildCommunityItemBlocks(communityItems);
          if (blocks.length > 0) {
            try {
              for (let bi = 0; bi < blocks.length; bi += 100) {
                await notionRetry(() =>
                  notion.blocks.children.append({
                    block_id: existingEntry.pageId,
                    // eslint-disable-next-line @typescript-eslint/no-explicit-any
                    children: blocks.slice(bi, bi + 100) as any,
                  })
                );
              }
            } catch (err) {
              syncLog(`[Community] appId=${game.appid} — ERREUR blocs: ${String(err)}`);
            }
          }
        }
        // Step B: create/update inline DB (every sync)
        try {
          const communityDbId = await syncGameCommunityDatabase(
            notion, existingEntry.pageId, communityItems, existingEntry.communityDbId
          );
          await notionRetry(() =>
            notion.pages.update({
              page_id: existingEntry.pageId,
              properties: {
                "Communauté v1": { checkbox: true },
                "Communauté v2": { checkbox: true },
                "Nb objets communauté": { number: communityItems.length },
                "Community DB": { rich_text: [{ text: { content: communityDbId } }] },
              },
            })
          );
          syncLog(`[Community] appId=${game.appid} — OK (${communityItems.length} objets)`);
        } catch (err) {
          syncLog(`[Community] appId=${game.appid} — ERREUR DB: ${String(err)}`);
        }
      }
    } else {
      const created = (await notionRetry(() =>
        notion.pages.create({
          parent: { type: "data_source_id", data_source_id: dbId },
          cover: { type: "external", external: { url: coverUrl } },
          ...(iconUrl
            ? { icon: { type: "external", external: { url: iconUrl } } }
            : {}),
          properties: { ...properties, Galerie: { checkbox: true }, "Galerie v2": { checkbox: true }, "Galerie v3": { checkbox: true }, "Galerie v4": { checkbox: true } },
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          children: buildGameImageBlocks(game.appid, storeDetails, game.img_icon_url, dlcItems) as any,
        })
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      )) as any;

      // Create DLC database for new pages with DLC
      if (dlcItems.length > 0) {
        try {
          const dlcDbId = await syncGameDlcDatabase(notion, created.id as string, dlcItems, undefined);
          await notionRetry(() =>
            notion.pages.update({
              page_id: created.id as string,
              properties: {
                "Galerie v5": { checkbox: true },
                "DLC DB": { rich_text: [{ text: { content: dlcDbId } }] },
              },
            })
          );
          syncLog(`[DLC] appId=${game.appid} — nouveau (${dlcItems.length} entrées, dbId=${dlcDbId})`);
        } catch (err) {
          syncLog(`[DLC] appId=${game.appid} — ERREUR création: ${String(err)}`);
        }
      }

      // Community items for new page ─────────────────────────────────────────
      const communityItemsNew = communityMap.get(game.appid) ?? [];
      if (communityItemsNew.length > 0) {
        try {
          // Append image blocks
          const blocks = buildCommunityItemBlocks(communityItemsNew);
          for (let bi = 0; bi < blocks.length; bi += 100) {
            await notionRetry(() =>
              notion.blocks.children.append({
                block_id: created.id as string,
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                children: blocks.slice(bi, bi + 100) as any,
              })
            );
          }
          // Create inline DB
          const communityDbId = await syncGameCommunityDatabase(
            notion, created.id as string, communityItemsNew, undefined
          );
          await notionRetry(() =>
            notion.pages.update({
              page_id: created.id as string,
              properties: {
                "Communauté v1": { checkbox: true },
                "Communauté v2": { checkbox: true },
                "Nb objets communauté": { number: communityItemsNew.length },
                "Community DB": { rich_text: [{ text: { content: communityDbId } }] },
              },
            })
          );
          syncLog(`[Community] appId=${game.appid} — nouveau (${communityItemsNew.length} objets)`);
        } catch (err) {
          syncLog(`[Community] appId=${game.appid} — ERREUR nouveau: ${String(err)}`);
        }
      }
    }
    synced++;
    if (synced % 25 === 0) {
      onProgress(`${synced}/${ownedGames.length} jeux synchronisés...`);
    }
  });

  return synced;
}

/**
 * Replaces the "Galerie" section in a Notion page with the full v4 asset set (gallery + DLC).
 */
async function replaceGalleryBlocks(
  notion: Client,
  pageId: string,
  appId: number,
  store: AppDetails | undefined,
  iconHash?: string,
  dlcItems?: DlcItem[]
): Promise<void> {
  // 1. List child blocks to find old gallery section
  const { results } = await notionRetry(() =>
    notion.blocks.children.list({ block_id: pageId, page_size: 100 })
  );

  // 2. Identify heading_3 "Galerie" + subsequent blocks (images + DLC section)
  let inGallery = false;
  const toDelete: string[] = [];
  for (const block of results) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const b = block as any;
    if (b.type === "heading_3") {
      const text: string = b.heading_3?.rich_text?.[0]?.plain_text ?? "";
      if (text === "Galerie") {
        inGallery = true;
        toDelete.push(b.id);
        continue;
      }
      if (inGallery) break; // Another heading = end of gallery section
    }
    if (inGallery) {
      if (b.type === "image" || b.type === "bulleted_list_item") {
        toDelete.push(b.id);
      } else {
        break; // Stop at first unrelated block
      }
    }
  }

  // 3. Delete old gallery blocks one by one
  for (const blockId of toDelete) {
    try {
      await notionRetry(() => notion.blocks.delete({ block_id: blockId }));
    } catch {
      // Non-critical: block may have been deleted already
    }
  }

  // 4. Append fresh gallery + DLC blocks
  await notionRetry(() =>
    notion.blocks.children.append({
      block_id: pageId,
      children: buildGameImageBlocks(appId, store, iconHash, dlcItems) as BlockObjectRequest[],
    })
  );
}

// ─── DLC types + helper ───────────────────────────────────────────────────────

interface DlcItem {
  appId: number;
  name: string;
  owned: boolean;
  releaseDate?: string;          // ISO YYYY-MM-DD
  priceFinalCents?: number;
  priceInitialCents?: number;
  discountPct?: number;
  priceFormatted?: string;
  priceInitialFormatted?: string;
  price?: number;                // kept for bulleted-list display (final price in €)
  isFree?: boolean;
  imageUrl?: string;
}

/**
 * Build DLC items for a game.
 * Primary source: dlcDetailsMap (IStoreBrowseService — has names for ALL DLC).
 * Fallback:       storeDetailsMap (appdetails — only available for owned/visible DLC).
 */
function buildDlcItems(
  gameAppId: number,
  store: AppDetails | undefined,
  ownedAppIds: Set<number>,
  storeDetailsMap: Map<number, AppDetails>,
  dlcDetailsMap?: Map<number, DlcDetail[]>
): DlcItem[] {
  if (!store?.dlc || store.dlc.length === 0) return [];

  const browseByAppId = new Map<number, DlcDetail>(
    (dlcDetailsMap?.get(gameAppId) ?? []).map((d) => [d.appId, d])
  );

  return store.dlc.map((dlcId): DlcItem => {
    const owned = ownedAppIds.has(dlcId);
    const browse = browseByAppId.get(dlcId);
    const fallback = storeDetailsMap.get(dlcId);

    if (browse) {
      const releaseDate = browse.releaseTimestamp
        ? new Date(browse.releaseTimestamp * 1000).toISOString().split("T")[0]
        : fallback?.release_date && !fallback.release_date.coming_soon
        ? parseSteamDate(fallback.release_date.date) ?? undefined
        : undefined;

      const priceFinal = browse.priceFinalCents;
      return {
        appId: dlcId,
        name: browse.name,
        owned,
        releaseDate,
        isFree: browse.isFree,
        priceFinalCents: priceFinal,
        priceInitialCents: browse.priceInitialCents,
        discountPct: browse.discountPct,
        priceFormatted: browse.priceFormatted,
        priceInitialFormatted: browse.priceInitialFormatted,
        price: priceFinal != null ? priceFinal / 100 : undefined,
        imageUrl:
          browse.headerImage ??
          `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${dlcId}/header.jpg`,
      };
    }

    if (fallback) {
      const releaseDate =
        fallback.release_date && !fallback.release_date.coming_soon
          ? parseSteamDate(fallback.release_date.date) ?? undefined
          : undefined;
      const priceFinal = fallback.price_overview?.final;
      return {
        appId: dlcId,
        name: fallback.name ?? `DLC ${dlcId}`,
        owned,
        releaseDate,
        isFree: fallback.is_free,
        priceFinalCents: priceFinal,
        priceInitialCents: fallback.price_overview?.initial,
        discountPct: fallback.price_overview?.discount_percent,
        priceFormatted: fallback.price_overview?.final_formatted,
        priceInitialFormatted: fallback.price_overview?.initial_formatted,
        price: priceFinal != null ? priceFinal / 100 : undefined,
        imageUrl: fallback.header_image ?? undefined,
      };
    }

    return { appId: dlcId, name: `DLC ${dlcId}`, owned };
  });
}

// ─── DLC inline database ─────────────────────────────────────────────────────

function buildDlcDbSchema() {
  return {
    Nom: { title: {} },
    "App ID": { number: { format: "number" as const } },
    "Prix (€)": { number: { format: "number" as const } },
    "Prix initial (€)": { number: { format: "number" as const } },
    "Remise (%)": { number: { format: "number" as const } },
    "Date de sortie": { date: {} },
    Possédé: { checkbox: {} },
    Gratuit: { checkbox: {} },
    "Image (URL)": { url: {} },
    "Page Steam": { url: {} },
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function buildDlcPageProperties(dlc: DlcItem): Record<string, any> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const props: Record<string, any> = {
    Nom: { title: [{ text: { content: dlc.name } }] },
    "App ID": { number: dlc.appId },
    Possédé: { checkbox: dlc.owned },
    Gratuit: { checkbox: dlc.isFree ?? false },
    "Page Steam": { url: `https://store.steampowered.com/app/${dlc.appId}` },
  };
  if (dlc.releaseDate) {
    props["Date de sortie"] = { date: { start: dlc.releaseDate } };
  }
  if (!dlc.isFree) {
    if (dlc.priceFinalCents != null) {
      props["Prix (€)"] = { number: dlc.priceFinalCents / 100 };
    }
    if (dlc.priceInitialCents != null && dlc.priceInitialCents !== dlc.priceFinalCents) {
      props["Prix initial (€)"] = { number: dlc.priceInitialCents / 100 };
    }
    if (dlc.discountPct != null && dlc.discountPct > 0) {
      props["Remise (%)"] = { number: dlc.discountPct };
    }
  }
  if (dlc.imageUrl) {
    props["Image (URL)"] = { url: dlc.imageUrl };
  }
  return props;
}

/**
 * Create or update the inline DLC database inside a game page.
 * NEVER deletes any existing page content — only appends the database if absent,
 * then upserts DLC entries.
 * Returns the database ID (stored in the game page's "DLC DB" property).
 */
async function syncGameDlcDatabase(
  notion: Client,
  gamePageId: string,
  dlcItems: DlcItem[],
  existingDlcDbId?: string
): Promise<string> {
  // 1. Find or create the DLC inline database.
  //    The stored ID may be a data source ID (current format) OR a database
  //    container ID (older syncs).  Try data source first, then container.
  let dbId = existingDlcDbId;

  if (dbId) {
    // Case A: stored value is a data source ID (most common — new syncs)
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const ds = await notionRetry(() => notion.dataSources.retrieve({ data_source_id: dbId! })) as any;
      if (ds.archived || ds.in_trash) {
        dbId = undefined; // gone — recreate
      }
      // dbId is already the data source ID — keep it
    } catch {
      // Not a valid data source ID — try as database container ID (legacy)
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const db = await notionRetry(() => notion.databases.retrieve({ database_id: dbId! })) as any;
        const dsId: string | undefined = db.data_sources?.[0]?.id;
        if (db.archived || db.in_trash || !dsId) {
          dbId = undefined; // broken or gone — recreate
        } else {
          dbId = dsId; // promote to data source ID
        }
      } catch {
        dbId = undefined; // neither format — recreate
      }
    }
  }

  if (!dbId) {
    const db = await notionRetry(() =>
      notion.databases.create({
        parent: { type: "page_id", page_id: gamePageId },
        is_inline: true,
        title: [{ type: "text", text: { content: "DLC" } }],
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        initial_data_source: { properties: buildDlcDbSchema() } as any,
      })
    );
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const dlcDsId: string | undefined = (db as any).data_sources?.[0]?.id;
    if (dlcDsId) {
      dbId = dlcDsId;
    } else {
      // Explicitly create data source if initial_data_source was ignored
      const ds = await notionRetry(() =>
        notion.dataSources.create({
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          parent: { type: "database_id", database_id: db.id } as any,
          title: [{ type: "text", text: { content: "DLC" } }],
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          properties: buildDlcDbSchema() as any,
        })
      );
      dbId = ds.id;
    }
  } else {
    // Ensure new columns exist in case schema was extended
    await addMissingDatabaseProperties(notion, dbId, buildDlcDbSchema());
  }

  // 2. Fetch existing DLC rows keyed by App ID
  const existingPages = await fetchAllDatabasePages(notion, dbId);
  const existingByAppId = new Map<number, string>(); // appId → pageId
  for (const page of existingPages) {
    const prop = page.properties["App ID"];
    if (prop?.type === "number" && prop.number !== null) {
      existingByAppId.set(prop.number, page.id);
    }
  }

  // 3. Upsert each DLC (3 concurrent, 600ms between batches)
  await batchProcess(dlcItems, 3, 600, async (dlc) => {
    const props = buildDlcPageProperties(dlc);
    const coverUrl = dlc.imageUrl ?? null;
    const existingPageId = existingByAppId.get(dlc.appId);

    if (existingPageId) {
      await notionRetry(() =>
        notion.pages.update({
          page_id: existingPageId,
          properties: props,
          ...(coverUrl ? { cover: { type: "external", external: { url: coverUrl } } } : {}),
        })
      );
    } else {
      await notionRetry(() =>
        notion.pages.create({
          parent: { type: "data_source_id", data_source_id: dbId! },
          properties: props,
          ...(coverUrl ? { cover: { type: "external", external: { url: coverUrl } } } : {}),
        })
      );
    }
  });

  return dbId!;
}

function buildGameImageBlocks(appId: number, store?: AppDetails, iconHash?: string, dlcItems?: DlcItem[]): BlockObjectRequest[] {
  const CDN = `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${appId}`;

  const img = (url: string): BlockObjectRequest => ({
    type: "image",
    image: { type: "external", external: { url } },
  });

  const blocks: BlockObjectRequest[] = [
    {
      type: "heading_3",
      heading_3: {
        rich_text: [{ type: "text", text: { content: "Galerie" } }],
        color: "default",
        is_toggleable: false,
      },
    },
  ];

  if (store) {
    // Assets CDN librairie — existent uniquement pour les jeux avec une page Store
    blocks.push(img(`${CDN}/library_hero.jpg`));       // Banner héro (1920×620)
    blocks.push(img(`${CDN}/library_600x900.jpg`));    // Portrait librairie (600×900)
    blocks.push(img(store.header_image ?? `${CDN}/header.jpg`));          // Header store (460×215)
    blocks.push(img(store.capsule_image ?? `${CDN}/capsule_616x353.jpg`)); // Capsule medium (616×353)
    blocks.push(img(`${CDN}/capsule_231x87.jpg`));     // Capsule small (231×87)
    blocks.push(img(`${CDN}/logo.png`));               // Logo transparent
  } else {
    // Jeu sans page Store (DLC, outil...) — uniquement les assets garantis
    blocks.push(img(`${CDN}/header.jpg`));
    blocks.push(img(`${CDN}/capsule_616x353.jpg`));
  }

  // Icône du jeu (hash disponible via l'API owned games)
  if (iconHash) {
    blocks.push(img(`https://media.steampowered.com/steamcommunity/public/images/apps/${appId}/${iconHash}.jpg`));
  }

  // Screenshots du Store API (jusqu'à 8, URLs garanties)
  if (store?.screenshots?.length) {
    for (const ss of store.screenshots.slice(0, 8)) {
      blocks.push(img(ss.path_full));
    }
  }

  // DLC section — max 50 entrées pour rester sous la limite Notion (100 blocs/requête)
  if (dlcItems && dlcItems.length > 0) {
    const owned = dlcItems.filter((d) => d.owned).length;
    blocks.push({
      type: "heading_3",
      heading_3: {
        rich_text: [
          {
            type: "text",
            text: {
              content: `DLC (${owned} possédé${owned !== 1 ? "s" : ""} / ${dlcItems.length} au total)`,
            },
          },
        ],
        color: "default",
        is_toggleable: false,
      },
    });

    const shown = dlcItems.slice(0, 50);
    for (const dlc of shown) {
      let label = dlc.owned ? "✅ " : "❌ ";
      label += dlc.name;
      if (dlc.releaseDate) {
        // Format ISO → DD/MM/YYYY
        const [y, m, d] = dlc.releaseDate.split("-");
        label += ` — ${d}/${m}/${y}`;
      }
      if (dlc.isFree) label += " — Gratuit";
      else if (dlc.price !== undefined) label += ` — ${dlc.price.toFixed(2)} €`;

      blocks.push({
        type: "bulleted_list_item",
        bulleted_list_item: {
          rich_text: [
            {
              type: "text",
              text: {
                content: label,
                link: { url: `https://store.steampowered.com/app/${dlc.appId}` },
              },
            },
          ],
          color: "default",
        },
      });
    }

    if (dlcItems.length > 50) {
      blocks.push({
        type: "bulleted_list_item",
        bulleted_list_item: {
          rich_text: [
            {
              type: "text",
              text: {
                content: `… et ${dlcItems.length - 50} autres DLC`,
                link: { url: `https://store.steampowered.com/app/${appId}` },
              },
            },
          ],
          color: "gray",
        },
      });
    }
  }

  return blocks;
}

function buildGameProperties(
  game: OwnedGame,
  recent?: RecentlyPlayedGame,
  ach?: { unlocked: number; total: number },
  store?: AppDetails,
  playerCount?: number,
  steamapisDetails?: SteamapisAppDetails
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
): Record<string, any> {
  const playtimeHours = minutesToHours(game.playtime_forever);
  const playtime2w =
    recent?.playtime_2weeks ?? game.playtime_2weeks
      ? minutesToHours((recent?.playtime_2weeks ?? game.playtime_2weeks)!)
      : null;

  const lastPlayed =
    game.rtime_last_played && game.rtime_last_played > 0
      ? new Date(game.rtime_last_played * 1000).toISOString().split("T")[0]
      : null;

  const platforms: string[] = [];
  if ((game.playtime_windows_forever ?? 0) > 0) platforms.push("Windows");
  if ((game.playtime_mac_forever ?? 0) > 0) platforms.push("Mac");
  if ((game.playtime_linux_forever ?? 0) > 0) platforms.push("Linux");
  if ((game.playtime_deck_forever ?? 0) > 0) platforms.push("Steam Deck");

  const winH = minutesToHours(game.playtime_windows_forever ?? 0);
  const macH = minutesToHours(game.playtime_mac_forever ?? 0);
  const linH = minutesToHours(game.playtime_linux_forever ?? 0);
  const deckH = minutesToHours(game.playtime_deck_forever ?? 0);

  const status = deriveStatus(game, ach);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const props: Record<string, any> = {
    Jeu: { title: [{ text: { content: game.name } }] },
    "App ID": { number: game.appid },
    "Temps de jeu (h)": { number: playtimeHours },
    "Page Steam": { url: getStorePage(game.appid) },
    Statut: { select: { name: status } },
  };

  if (playtime2w !== null) props["Session récente (h)"] = { number: playtime2w };
  if (lastPlayed) props["Dernière session"] = { date: { start: lastPlayed } };
  if (winH > 0) props["Windows (h)"] = { number: winH };
  if (macH > 0) props["Mac (h)"] = { number: macH };
  if (linH > 0) props["Linux (h)"] = { number: linH };
  if (deckH > 0) props["Steam Deck (h)"] = { number: deckH };
  if (playerCount && playerCount > 0) props["Joueurs actuels"] = { number: playerCount };

  if (ach && ach.total > 0) {
    props["Succès débloqués"] = { number: ach.unlocked };
    props["Total succès"] = { number: ach.total };
    props["% Succès"] = { number: Math.round((ach.unlocked / ach.total) * 100) };
  }
  if (platforms.length > 0) {
    props["Plateformes"] = { multi_select: platforms.map((p) => ({ name: p })) };
  }

  // Store API metadata (only for recently played games)
  if (store) {
    if (store.genres && store.genres.length > 0) {
      props["Genres"] = {
        multi_select: store.genres.map((g) => ({ name: g.description })),
      };
    }
    if (store.developers && store.developers.length > 0) {
      props["Développeur"] = {
        rich_text: [{ text: { content: store.developers.join(", ") } }],
      };
    }
    if (store.publishers && store.publishers.length > 0) {
      props["Éditeur"] = {
        rich_text: [{ text: { content: store.publishers.join(", ") } }],
      };
    }
    if (store.release_date && !store.release_date.coming_soon) {
      // Steam date format varies ("8 mai, 2026" / "May 8, 2026" / "2026")
      // Store as text in rich_text or try to parse to ISO date
      const parsed = parseSteamDate(store.release_date.date);
      if (parsed) props["Date de sortie"] = { date: { start: parsed } };
    }
    if (store.metacritic?.score) {
      props["Metacritic"] = { number: store.metacritic.score };
    }
    if (store.recommendations?.total) {
      props["Recommandations"] = { number: store.recommendations.total };
    }
    if (store.short_description) {
      props["Description"] = {
        rich_text: [
          { text: { content: store.short_description.slice(0, 2000) } },
        ],
      };
    }
    props["Gratuit"] = { checkbox: store.is_free };
    if (!store.is_free && store.price_overview) {
      props["Prix (€)"] = { number: store.price_overview.final / 100 };
    }
    // Fields available in the Store API that were previously steamapis-only
    if (store.categories && store.categories.length > 0) {
      props["Catégories"] = {
        multi_select: store.categories.slice(0, 20).map((c) => ({ name: c.description })),
      };
      // Derive controller support from Steam category IDs (18=partial, 28=full)
      const hasFull = store.categories.some((c) => c.id === 28);
      const hasPartial = store.categories.some((c) => c.id === 18);
      if (hasFull) props["Support manette"] = { select: { name: "Complet" } };
      else if (hasPartial) props["Support manette"] = { select: { name: "Partiel" } };
    }
    if (store.website) {
      props["Site web"] = { url: store.website };
    }
    const requiredAge = Number(store.required_age ?? 0);
    if (requiredAge > 0) {
      props["Âge requis"] = { number: requiredAge };
    }
    if (store.dlc && store.dlc.length > 0) {
      props["Nombre de DLC"] = { number: store.dlc.length };
    }
  }

  // Enriched fields from steamapis.com — overrides Store API only when steamapis has richer data
  if (steamapisDetails) {
    // Only overwrite if the Store API didn't already supply the value
    if (!props["Site web"] && steamapisDetails.website) {
      props["Site web"] = { url: steamapisDetails.website };
    }
    if (!props["Support manette"] && steamapisDetails.controllerSupport) {
      const label =
        steamapisDetails.controllerSupport === "full"
          ? "Complet"
          : steamapisDetails.controllerSupport === "partial"
          ? "Partiel"
          : null;
      if (label) props["Support manette"] = { select: { name: label } };
    }
    // steamapis has more precise recommendation counts — always prefer it
    if (steamapisDetails.recommendations?.total != null) {
      props["Recommandations"] = { number: steamapisDetails.recommendations.total };
    }
    if (!props["Âge requis"] && steamapisDetails.requiredAge > 0) {
      props["Âge requis"] = { number: steamapisDetails.requiredAge };
    }
    if (!props["Catégories"] && steamapisDetails.categories && steamapisDetails.categories.length > 0) {
      props["Catégories"] = {
        multi_select: steamapisDetails.categories
          .slice(0, 20)
          .map((c) => ({ name: c.description })),
      };
    }
    if (!props["Nombre de DLC"] && steamapisDetails.dlc && steamapisDetails.dlc.length > 0) {
      props["Nombre de DLC"] = { number: steamapisDetails.dlc.length };
    }
    // Fill genres/dev/pub/metacritic/price only if Store API didn't provide them
    if (!store && steamapisDetails.genres && steamapisDetails.genres.length > 0) {
      props["Genres"] = {
        multi_select: steamapisDetails.genres.map((g) => ({ name: g.description })),
      };
    }
    if (!store && steamapisDetails.developers && steamapisDetails.developers.length > 0) {
      props["Développeur"] = {
        rich_text: [{ text: { content: steamapisDetails.developers.join(", ") } }],
      };
    }
    if (!store && steamapisDetails.publishers && steamapisDetails.publishers.length > 0) {
      props["Éditeur"] = {
        rich_text: [{ text: { content: steamapisDetails.publishers.join(", ") } }],
      };
    }
    if (!store && steamapisDetails.metacritic?.score != null) {
      props["Metacritic"] = { number: steamapisDetails.metacritic.score };
    }
    if (!store) {
      props["Gratuit"] = { checkbox: steamapisDetails.isFree };
      if (!steamapisDetails.isFree && steamapisDetails.priceOverview?.final != null) {
        props["Prix (€)"] = { number: steamapisDetails.priceOverview.final / 100 };
      }
    }
  }

  // Image URLs: prefer Store API values (new Akamai CDN) over constructed ones (old CDN, 404 for newer games)
  props["Header (URL)"] = { url: store?.header_image ?? getGameHeaderImageUrl(game.appid) };
  props["Capsule (URL)"] = { url: store?.capsule_image ?? getGameCapsuleImageUrl(game.appid) };
  props["Portrait (URL)"] = {
    url: store?.header_image ?? `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${game.appid}/library_600x900_2x.jpg`,
  };

  return props;
}

/** Parse Steam's localized date string to ISO YYYY-MM-DD. Returns null if unparseable. */
/** Parse Steam date string to ISO YYYY-MM-DD. Handles English and French locales. */
const FRENCH_MONTHS: Record<string, number> = {
  janvier: 0, février: 1, mars: 2, avril: 3, mai: 4, juin: 5,
  juillet: 6, août: 7, septembre: 8, octobre: 9, novembre: 10, décembre: 11,
};

function parseSteamDate(dateStr: string): string | null {
  if (!dateStr) return null;
  // Standard JS parsing (works for English: "May 8, 2026", ISO dates, year-only)
  try {
    const d = new Date(dateStr);
    if (!isNaN(d.getTime())) return d.toISOString().split("T")[0];
  } catch { /* ignore */ }
  // French format: "8 mai 2026", "8 mai, 2026", "mai 2026"
  const normalized = dateStr.toLowerCase().replace(/,/g, "").trim();
  const parts = normalized.split(/\s+/);
  for (const [name, idx] of Object.entries(FRENCH_MONTHS)) {
    const mIdx = parts.indexOf(name);
    if (mIdx === -1) continue;
    const yearPart = parts.find((p) => /^\d{4}$/.test(p));
    if (!yearPart) continue;
    const dayPart = parts.find((p) => /^\d{1,2}$/.test(p) && parseInt(p) <= 31);
    const d = new Date(parseInt(yearPart), idx, dayPart ? parseInt(dayPart) : 1);
    if (!isNaN(d.getTime())) return d.toISOString().split("T")[0];
  }
  return null;
}

function deriveStatus(
  game: OwnedGame,
  ach?: { unlocked: number; total: number }
): string {
  if (game.playtime_forever === 0) return "Jamais joué";
  if (ach && ach.total > 0 && ach.unlocked === ach.total)
    return "Complété à 100%";
  if (game.playtime_2weeks && game.playtime_2weeks > 0) return "En cours";
  if (game.rtime_last_played) {
    const sixMonthsAgo = Date.now() / 1000 - 60 * 60 * 24 * 180;
    if (game.rtime_last_played > sixMonthsAgo) return "En cours";
  }
  if (game.playtime_forever < 60) return "Lancé"; // < 1 hour
  return "Joué";
}

// ─── Achievements sync ────────────────────────────────────────────────────────

async function syncAchievements(
  notion: Client,
  dbId: string,
  achievementsMap: Map<
    number,
    { unlocked: number; total: number; entries: AchievementEntry[] }
  >,
  onProgress: (msg: string) => void
): Promise<number> {
  // Collect ALL entries (locked + unlocked)
  const allEntries: AchievementEntry[] = [];
  for (const { entries } of achievementsMap.values()) {
    allEntries.push(...entries);
  }

  if (allEntries.length === 0) return 0;

  // Fetch existing entries to detect new ones and status changes
  const existing = await fetchAllDatabasePages(notion, dbId);
  const existingMap = new Map<string, { pageId: string; isUnlocked: boolean }>();
  for (const page of existing) {
    const appIdProp = page.properties["App ID"];
    const nameProp = page.properties["Succès"];
    const unlockedProp = page.properties["Débloqué"];
    const appId =
      appIdProp?.type === "number" ? (appIdProp.number ?? 0) : 0;
    const name =
      nameProp?.type === "title"
        ? nameProp.title.map((t) => t.plain_text).join("")
        : "";
    const isUnlocked =
      unlockedProp?.type === "checkbox" ? unlockedProp.checkbox : false;
    existingMap.set(`${appId}::${name}`, { pageId: page.id, isUnlocked });
  }

  const toCreate: AchievementEntry[] = [];
  const toUpdate: Array<{ pageId: string; entry: AchievementEntry }> = [];

  for (const entry of allEntries) {
    const key = `${entry.appId}::${entry.displayName}`;
    const existingEntry = existingMap.get(key);
    if (!existingEntry) {
      toCreate.push(entry);
    } else if (entry.achieved && !existingEntry.isUnlocked) {
      toUpdate.push({ pageId: existingEntry.pageId, entry });
    }
  }

  onProgress(
    `${toCreate.length} nouveaux succès · ${toUpdate.length} déblocages...`
  );

  // Create new entries
  await batchProcess(toCreate, 5, 1000, async (entry) => {
    const unlockDate =
      entry.achieved && entry.unlocktime > 0
        ? new Date(entry.unlocktime * 1000).toISOString().split("T")[0]
        : null;

    // Use colored icon for unlocked achievements, gray icon for locked ones
    const pageIconUrl = entry.achieved
      ? (entry.icon || entry.icongray || null)
      : (entry.icongray || entry.icon || null);

    await notionRetry(() =>
      notion.pages.create({
        parent: { type: "data_source_id", data_source_id: dbId },
        ...(pageIconUrl
          ? { icon: { type: "external", external: { url: pageIconUrl } } }
          : {}),
        properties: {
          Succès: { title: [{ text: { content: entry.displayName } }] },
          Jeu: { rich_text: [{ text: { content: entry.gameName } }] },
          "App ID": { number: entry.appId },
          Description: {
            rich_text: [{ text: { content: entry.description ?? "" } }],
          },
          "Rareté (%)": { number: entry.globalPct },
          Débloqué: { checkbox: entry.achieved },
          ...(entry.icon ? { "Image (URL)": { url: entry.icon } } : {}),
          ...(unlockDate
            ? { "Débloqué le": { date: { start: unlockDate } } }
            : {}),
        },
      })
    );
  });

  // Update entries that were just unlocked
  await batchProcess(toUpdate, 5, 1000, async ({ pageId, entry }) => {
    const unlockDate =
      entry.unlocktime > 0
        ? new Date(entry.unlocktime * 1000).toISOString().split("T")[0]
        : null;
    await notionRetry(() =>
      notion.pages.update({
        page_id: pageId,
        properties: {
          Débloqué: { checkbox: true },
          ...(unlockDate
            ? { "Débloqué le": { date: { start: unlockDate } } }
            : {}),
        },
      })
    );
  });

  return allEntries.filter((e) => e.achieved).length;
}

// ─── Profile page ─────────────────────────────────────────────────────────────

interface ProfileData {
  profile: SteamProfile;
  steamLevel: number;
  friendCount: number;
  bans: Awaited<ReturnType<typeof getPlayerBans>>;
  ownedGames: OwnedGame[];
  recentGames: RecentlyPlayedGame[];
  playerBadges: PlayerBadgesData | null;
  wishlistCount?: number;
  workshopCount?: number;
  groupsCount?: number;
}

async function updateProfilePage(
  notion: Client,
  pageId: string,
  data: ProfileData
): Promise<void> {
  // Clear existing non-database blocks
  const childrenResp = await notion.blocks.children.list({
    block_id: pageId,
    page_size: 100,
  });
  const toDelete = childrenResp.results.filter(
    (b) =>
      (b as { type?: string }).type !== "child_database" &&
      (b as { type?: string }).type !== "child_page"
  );
  await batchProcess(toDelete, 5, 1200, async (block) => {
    await notionRetry(() =>
      notion.blocks.delete({ block_id: block.id })
    );
  });

  const blocks = buildProfileBlocks(data);
  // Notion limits to 100 blocks per append — split if needed
  for (let i = 0; i < blocks.length; i += 100) {
    await notion.blocks.children.append({
      block_id: pageId,
      children: blocks.slice(i, i + 100) as BlockObjectRequest[],
    });
  }
}

function buildProfileBlocks(data: ProfileData): BlockObjectRequest[] {
  const { profile, steamLevel, friendCount, bans, ownedGames, recentGames, playerBadges, wishlistCount, workshopCount, groupsCount } =
    data;

  const totalPlaytime = Math.round(
    ownedGames.reduce((acc, g) => acc + g.playtime_forever, 0) / 60
  );
  const neverPlayed = ownedGames.filter(
    (g) => g.playtime_forever === 0
  ).length;
  const syncDate = new Date().toLocaleString("fr-FR", {
    day: "2-digit",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  const blocks: BlockObjectRequest[] = [
    // Last sync callout
    {
      type: "callout",
      callout: {
        rich_text: [
          {
            type: "text",
            text: { content: `Dernière synchronisation : ${syncDate}` },
          },
        ],
        color: "blue_background",
      },
    },
    { type: "divider", divider: {} },
    // Profile heading
    {
      type: "heading_2",
      heading_2: {
        rich_text: [{ type: "text", text: { content: "Profil" } }],
        color: "default",
        is_toggleable: false,
      },
    },
    {
      type: "paragraph",
      paragraph: {
        rich_text: [
          {
            type: "text",
            text: {
              content: `${profile.personaname}`,
            },
            annotations: { bold: true, italic: false, strikethrough: false, underline: false, code: false, color: "default" },
          },
          {
            type: "text",
            text: {
              content: ` · Niveau ${steamLevel}`,
            },
          },
          ...(friendCount >= 0
            ? [
                {
                  type: "text" as const,
                  text: { content: ` · ${friendCount} amis` },
                },
              ]
            : []),
        ],
      },
    },
    {
      type: "paragraph",
      paragraph: {
        rich_text: [
          {
            type: "text",
            text: {
              content: "Voir le profil Steam",
              link: { url: profile.profileurl },
            },
            annotations: { bold: false, italic: false, strikethrough: false, underline: false, code: false, color: "default" },
          },
        ],
      },
    },
    ...(playerBadges
      ? [
          {
            type: "bulleted_list_item" as const,
            bulleted_list_item: {
              rich_text: [
                {
                  type: "text" as const,
                  text: {
                    content: `${playerBadges.player_xp.toLocaleString("fr-FR")} XP · ${playerBadges.badges.length} badges`,
                  },
                },
              ],
              color: "default" as const,
            },
          },
          {
            type: "bulleted_list_item" as const,
            bulleted_list_item: {
              rich_text: [
                {
                  type: "text" as const,
                  text: {
                    content: `${playerBadges.player_xp_needed_to_level_up.toLocaleString("fr-FR")} XP pour le niveau ${playerBadges.player_level + 1}`,
                  },
                },
              ],
              color: "default" as const,
            },
          },
        ]
      : []),
    { type: "divider" as const, divider: {} },
    // Stats heading
    {
      type: "heading_2",
      heading_2: {
        rich_text: [{ type: "text", text: { content: "Bibliothèque" } }],
        color: "default",
        is_toggleable: false,
      },
    },
    {
      type: "bulleted_list_item",
      bulleted_list_item: {
        rich_text: [
          {
            type: "text",
            text: { content: `${ownedGames.length} jeux possédés` },
          },
        ],
        color: "default",
      },
    },
    {
      type: "bulleted_list_item",
      bulleted_list_item: {
        rich_text: [
          {
            type: "text",
            text: { content: `${totalPlaytime}h de jeu total` },
          },
        ],
        color: "default",
      },
    },
    {
      type: "bulleted_list_item",
      bulleted_list_item: {
        rich_text: [
          {
            type: "text",
            text: {
              content: `${neverPlayed} jeux jamais lancés (${Math.round((neverPlayed / ownedGames.length) * 100)}%)`,
            },
          },
        ],
        color: "default",
      },
    },
    ...(wishlistCount != null && wishlistCount > 0
      ? [
          {
            type: "bulleted_list_item" as const,
            bulleted_list_item: {
              rich_text: [
                {
                  type: "text" as const,
                  text: { content: `${wishlistCount} jeux dans la liste de souhaits` },
                },
              ],
              color: "default" as const,
            },
          },
        ]
      : []),
    ...(workshopCount != null && workshopCount > 0
      ? [
          {
            type: "bulleted_list_item" as const,
            bulleted_list_item: {
              rich_text: [
                {
                  type: "text" as const,
                  text: { content: `${workshopCount} élément(s) publiés sur le Workshop` },
                },
              ],
              color: "default" as const,
            },
          },
        ]
      : []),
    ...(groupsCount != null && groupsCount > 0
      ? [
          {
            type: "bulleted_list_item" as const,
            bulleted_list_item: {
              rich_text: [
                {
                  type: "text" as const,
                  text: { content: `Membre de ${groupsCount} groupe(s) Steam` },
                },
              ],
              color: "default" as const,
            },
          },
        ]
      : []),
  ];

  // Bans section (only if any ban exists)
  if (bans && (bans.VACBanned || bans.NumberOfGameBans > 0)) {
    blocks.push({ type: "divider", divider: {} });
    blocks.push({
      type: "callout",
      callout: {
        rich_text: [
          {
            type: "text",
            text: {
              content: [
                bans.VACBanned ? `VAC Ban (${bans.NumberOfVACBans} ban(s), il y a ${bans.DaysSinceLastBan} jours)` : null,
                bans.NumberOfGameBans > 0 ? `${bans.NumberOfGameBans} Game Ban(s)` : null,
              ]
                .filter(Boolean)
                .join(" · "),
            },
          },
        ],
        color: "red_background",
      },
    });
  }

  // Recent activity
  if (recentGames.length > 0) {
    blocks.push({ type: "divider", divider: {} });
    blocks.push({
      type: "heading_2",
      heading_2: {
        rich_text: [
          {
            type: "text",
            text: { content: "Activité récente (14 derniers jours)" },
          },
        ],
        color: "default",
        is_toggleable: false,
      },
    });
    for (const game of recentGames) {
      const hours = minutesToHours(game.playtime_2weeks);
      blocks.push({
        type: "bulleted_list_item",
        bulleted_list_item: {
          rich_text: [
            {
              type: "text",
              text: {
                content: `${game.name}`,
                link: { url: `https://store.steampowered.com/app/${game.appid}` },
              },
              annotations: { bold: false, italic: false, strikethrough: false, underline: false, code: false, color: "default" },
            },
            {
              type: "text",
              text: { content: ` — ${hours}h` },
            },
          ],
          color: "default",
        },
      });
    }
  }

  return blocks;
}

// ─── Friends enrichment ───────────────────────────────────────────────────────

async function enrichFriends(
  friends: SteamFriend[]
): Promise<Array<SteamFriend & SteamPlayerSummary>> {
  const result: Array<SteamFriend & SteamPlayerSummary> = [];
  const BATCH_SIZE = 100;

  for (let i = 0; i < friends.length; i += BATCH_SIZE) {
    const batch = friends.slice(i, i + BATCH_SIZE);
    const summaries = await getPlayerSummaries(batch.map((f) => f.steamid));
    const summaryMap = new Map(summaries.map((s) => [s.steamid, s]));
    for (const friend of batch) {
      const summary = summaryMap.get(friend.steamid);
      if (summary) result.push({ ...friend, ...summary });
    }
    if (i + BATCH_SIZE < friends.length) await sleep(500);
  }
  return result;
}

// ─── Wishlist sync ────────────────────────────────────────────────────────────

async function syncWishlist(
  notion: Client,
  dbId: string,
  wishlist: WishlistItem[],
  storeDetailsMap: Map<number, AppDetails>,
  onProgress: (msg: string) => void
): Promise<number> {
  if (wishlist.length === 0) return 0;

  const existing = await fetchAllDatabasePages(notion, dbId);
  const existingByAppId = new Map<number, string>();
  for (const page of existing) {
    const appIdProp = page.properties["App ID"];
    if (appIdProp?.type === "number" && appIdProp.number !== null) {
      existingByAppId.set(appIdProp.number, page.id);
    }
  }

  let synced = 0;
  await batchProcess(wishlist, 5, 1200, async (item) => {
    const store = storeDetailsMap.get(item.appid);
    const addedDate =
      item.added > 0
        ? new Date(item.added * 1000).toISOString().split("T")[0]
        : null;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const properties: Record<string, any> = {
      Jeu: {
        title: [{ text: { content: store?.name ?? `App ${item.appid}` } }],
      },
      "App ID": { number: item.appid },
      "Page Steam": { url: getStorePage(item.appid) },
      Priorité: { number: item.priority },
      ...(addedDate ? { "Date d'ajout": { date: { start: addedDate } } } : {}),
    };

    if (store) {
      if (store.genres?.length) {
        properties["Genres"] = {
          multi_select: store.genres.map((g) => ({ name: g.description })),
        };
      }
      if (store.categories?.length) {
        properties["Catégories"] = {
          multi_select: store.categories.slice(0, 20).map((c) => ({ name: c.description })),
        };
        const hasFull = store.categories.some((c) => c.id === 28);
        const hasPartial = store.categories.some((c) => c.id === 18);
        if (hasFull) properties["Support manette"] = { select: { name: "Complet" } };
        else if (hasPartial) properties["Support manette"] = { select: { name: "Partiel" } };
        else properties["Support manette"] = { select: { name: "Aucun" } };
      }
      if (store.developers?.length) {
        properties["Développeur"] = {
          rich_text: [{ text: { content: store.developers.join(", ") } }],
        };
      }
      if (store.publishers?.length) {
        properties["Éditeur"] = {
          rich_text: [{ text: { content: store.publishers.join(", ") } }],
        };
      }
      if (store.short_description) {
        properties["Description"] = {
          rich_text: [{ text: { content: store.short_description.slice(0, 2000) } }],
        };
      }
      if (store.release_date && !store.release_date.coming_soon) {
        const parsed = parseSteamDate(store.release_date.date);
        if (parsed) properties["Date de sortie"] = { date: { start: parsed } };
      }
      if (store.platforms) {
        const plats: string[] = [];
        if (store.platforms.windows) plats.push("Windows");
        if (store.platforms.mac) plats.push("Mac");
        if (store.platforms.linux) plats.push("Linux");
        if (plats.length > 0) {
          properties["Plateformes"] = { multi_select: plats.map((p) => ({ name: p })) };
        }
      }
      properties["Gratuit"] = { checkbox: store.is_free };
      if (!store.is_free && store.price_overview) {
        const po = store.price_overview;
        properties["Prix (€)"] = { number: po.final / 100 };
        if (po.discount_percent > 0) {
          properties["Prix initial (€)"] = { number: po.initial / 100 };
          properties["Remise (%)"] = { number: po.discount_percent };
        }
      }
      if (store.metacritic?.score) {
        properties["Metacritic"] = { number: store.metacritic.score };
      }
      if (store.recommendations?.total) {
        properties["Recommandations"] = { number: store.recommendations.total };
      }
      if (store.achievements?.total) {
        properties["Total succès"] = { number: store.achievements.total };
      }
      if (store.dlc?.length) {
        properties["Nombre de DLC"] = { number: store.dlc.length };
      }
      const requiredAge = Number(store.required_age ?? 0);
      if (requiredAge > 0) {
        properties["Âge requis"] = { number: requiredAge };
      }
      if (store.website) {
        properties["Site web"] = { url: store.website };
      }
      properties["Header (URL)"] = { url: store.header_image ?? getGameHeaderImageUrl(item.appid) };
      properties["Capsule (URL)"] = { url: store.capsule_image ?? getGameCapsuleImageUrl(item.appid) };
    } else {
      properties["Header (URL)"] = { url: getGameHeaderImageUrl(item.appid) };
      properties["Capsule (URL)"] = { url: getGameCapsuleImageUrl(item.appid) };
    }

    const coverUrl = store?.header_image ?? getGameHeroImageUrl(item.appid);
    const iconUrl = getGameHeaderImageUrl(item.appid);
    const existingPageId = existingByAppId.get(item.appid);
    if (existingPageId) {
      await notionRetry(() =>
        notion.pages.update({
          page_id: existingPageId,
          properties,
          cover: { type: "external", external: { url: coverUrl } },
          icon: { type: "external", external: { url: iconUrl } },
        })
      );
    } else {
      await notionRetry(() =>
        notion.pages.create({
          parent: { type: "data_source_id", data_source_id: dbId },
          cover: { type: "external", external: { url: coverUrl } },
          icon: { type: "external", external: { url: iconUrl } },
          properties,
        })
      );
    }
    synced++;
  });

  onProgress(`${synced} jeux dans la liste de souhaits synchronisés.`);
  return synced;
}

// ─── Friends sync ─────────────────────────────────────────────────────────────

async function syncFriends(
  notion: Client,
  dbId: string,
  friends: Array<SteamFriend & SteamPlayerSummary>,
  onProgress: (msg: string) => void
): Promise<number> {
  if (friends.length === 0) return 0;

  const existing = await fetchAllDatabasePages(notion, dbId);
  const existingBySteamId = new Map<string, string>();
  for (const page of existing) {
    const idProp = page.properties["Steam ID"];
    if (idProp?.type === "rich_text") {
      const steamId = idProp.rich_text.map((t) => t.plain_text).join("");
      if (steamId) existingBySteamId.set(steamId, page.id);
    }
  }

  let synced = 0;
  await batchProcess(friends, 5, 1200, async (friend) => {
    const statLabel = getPersonaStateLabel(friend.personastate ?? 0);
    const friendSince =
      friend.friend_since > 0
        ? new Date(friend.friend_since * 1000).toISOString().split("T")[0]
        : null;
    const lastLogoff =
      friend.lastlogoff && friend.lastlogoff > 0
        ? new Date(friend.lastlogoff * 1000).toISOString().split("T")[0]
        : null;
    const accountCreated =
      friend.timecreated && friend.timecreated > 0
        ? new Date(friend.timecreated * 1000).toISOString().split("T")[0]
        : null;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const properties: Record<string, any> = {
      Pseudo: {
        title: [
          { text: { content: friend.personaname ?? `Steam ${friend.steamid}` } },
        ],
      },
      "Steam ID": { rich_text: [{ text: { content: friend.steamid } }] },
      Profil: { url: friend.profileurl },
      Statut: { select: { name: statLabel } },
      ...(friend.loccountrycode
        ? { Pays: { rich_text: [{ text: { content: friend.loccountrycode } }] } }
        : {}),
      ...(friend.realname
        ? { "Nom réel": { rich_text: [{ text: { content: friend.realname } }] } }
        : {}),
      ...(friendSince ? { "Ami depuis": { date: { start: friendSince } } } : {}),
      ...(lastLogoff ? { "Dernière connexion": { date: { start: lastLogoff } } } : {}),
      ...(accountCreated ? { "Compte créé le": { date: { start: accountCreated } } } : {}),
    };

    const avatarUrl = friend.avatarfull ?? "";
    const existingPageId = existingBySteamId.get(friend.steamid);
    if (existingPageId) {
      await notionRetry(() =>
        notion.pages.update({
          page_id: existingPageId,
          properties,
          ...(avatarUrl
            ? {
                cover: { type: "external", external: { url: avatarUrl } },
                icon: { type: "external", external: { url: avatarUrl } },
              }
            : {}),
        })
      );
    } else {
      await notionRetry(() =>
        notion.pages.create({
          parent: { type: "data_source_id", data_source_id: dbId },
          ...(avatarUrl
            ? {
                cover: { type: "external", external: { url: avatarUrl } },
                icon: { type: "external", external: { url: avatarUrl } },
              }
            : {}),
          properties,
        })
      );
    }
    synced++;
  });

  onProgress(`${synced} amis synchronisés.`);
  return synced;
}

// ─── Badges sync ─────────────────────────────────────────────────────────────

async function syncBadges(
  notion: Client,
  dbId: string,
  badges: PlayerBadge[],
  gameNameMap: Map<number, string>,
  gameIconMap: Map<number, string>,
  inventoryItems: InventoryItem[],
  onProgress: (msg: string) => void
): Promise<number> {
  // ── 1. Badge asset info (real names + icons) from Steam Economy API ─────
  const idsWithItems = badges
    .map((b) => b.communityitemid)
    .filter((id): id is string => !!id);

  onProgress(`Récupération des icônes Steam pour ${idsWithItems.length} badges...`);
  const assetInfoMap: Map<string, BadgeAssetInfo> =
    idsWithItems.length > 0
      ? await getBadgeAssetInfoBatch(idsWithItems)
      : new Map();

  // ── 2. Trading cards for all game badges (parallel batches) ────────────
  const gameAppIds = [
    ...new Set(badges.filter((b) => (b.appid ?? 0) > 0).map((b) => b.appid!)),
  ];
  const cardsByAppId = new Map<number, TradingCard[]>();
  if (gameAppIds.length > 0) {
    onProgress(`Récupération des cartes pour ${gameAppIds.length} jeux...`);
    const CARD_BATCH = 5;
    for (let i = 0; i < gameAppIds.length; i += CARD_BATCH) {
      const batch = gameAppIds.slice(i, i + CARD_BATCH);
      const results = await Promise.all(
        batch.map((appId) => getTradingCardsForApp(appId))
      );
      batch.forEach((appId, idx) => {
        if (results[idx].length > 0) cardsByAppId.set(appId, results[idx]);
      });
      if (i + CARD_BATCH < gameAppIds.length) await sleep(1200);
    }
    onProgress(`Cartes récupérées pour ${cardsByAppId.size} jeux.`);
  }

  // ── 3. Owned cards from user's inventory, keyed by appId ───────────────
  // Trading cards have item_class_2 tag and a Game_{appid} tag.
  const ownedCardsByAppId = new Map<number, Set<string>>();
  for (const item of inventoryItems) {
    const gameTag = item.tags?.find((t) => t.category === "Game");
    const classTag = item.tags?.find(
      (t) => t.category === "item_class" && t.internal_name === "item_class_2"
    );
    if (!gameTag || !classTag) continue;
    const match = gameTag.internal_name.match(/^Game_(\d+)$/);
    if (!match) continue;
    const appId = parseInt(match[1], 10);
    if (!ownedCardsByAppId.has(appId)) ownedCardsByAppId.set(appId, new Set());
    ownedCardsByAppId.get(appId)!.add(item.market_name);
  }

  // ── 4. Fetch existing badge pages ─────────────────────────────────────
  const existing = await fetchAllDatabasePages(notion, dbId);
  // Key: "badgeid:level" → { pageId, hasCards }
  const existingByKey = new Map<string, { pageId: string; hasCards: boolean }>();
  for (const page of existing) {
    const idProp = page.properties["Badge ID"];
    const lvlProp = page.properties["Niveau"];
    const hasCardsProp = page.properties["Cartes ajoutées"];
    const id = idProp?.type === "number" ? (idProp.number ?? 0) : 0;
    const lvl = lvlProp?.type === "number" ? (lvlProp.number ?? 0) : 0;
    const hasCards =
      hasCardsProp?.type === "checkbox" ? hasCardsProp.checkbox : false;
    existingByKey.set(`${id}:${lvl}`, { pageId: page.id, hasCards });
  }

  // ── 5. Sync each badge ───────────────────────────────────────────────
  let synced = 0;
  await batchProcess(badges, 5, 1000, async (badge) => {
    const isGameBadge = (badge.appid ?? 0) > 0;
    const assetInfo = badge.communityitemid
      ? assetInfoMap.get(badge.communityitemid)
      : undefined;

    // Badge name: prefer real name from Steam Economy API
    let badgeName: string;
    if (assetInfo?.name) {
      badgeName = assetInfo.name;
    } else if (isGameBadge && badge.appid) {
      const gameName = gameNameMap.get(badge.appid) ?? `App ${badge.appid}`;
      badgeName = `${gameName} — Badge niveau ${badge.level}`;
    } else {
      badgeName = `Badge #${badge.badgeid} (Niveau ${badge.level})`;
    }

    const badgeType = isGameBadge ? "Jeu" : "Système";
    const isFoil = (badge.border_color ?? 0) > 0;

    // Badge icon: Economy CDN URL from asset info
    let imageUrl: string | null = null;
    const iconHash = assetInfo?.icon_url || assetInfo?.icon_url_large;
    if (iconHash) {
      imageUrl = getBadgeIconCdnUrl(iconHash);
    } else if (isGameBadge && badge.appid) {
      // Fallback: game badge images use hash-based filenames — use the game icon instead
      const gameIconHash = gameIconMap.get(badge.appid);
      if (gameIconHash) {
        imageUrl = getGameIconUrl(badge.appid, gameIconHash);
      }
    } else if (!isGameBadge) {
      imageUrl = `https://cdn.cloudflare.steamstatic.com/steamcommunity/public/images/badges/${badge.badgeid}/${badge.level}.png`;
    }

    // Cover: game banner for game badges, badge icon for system badges
    const coverUrl =
      isGameBadge && badge.appid
        ? getGameHeaderImageUrl(badge.appid)
        : (imageUrl ?? null);

    const completionDate =
      badge.completion_time > 0
        ? new Date(badge.completion_time * 1000).toISOString().split("T")[0]
        : null;

    // Trading cards for this badge
    const allCards =
      isGameBadge && badge.appid
        ? (cardsByAppId.get(badge.appid) ?? [])
        : [];
    const ownedCardNames =
      isGameBadge && badge.appid
        ? (ownedCardsByAppId.get(badge.appid) ?? new Set<string>())
        : new Set<string>();
    const hasCardsData = allCards.length > 0;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const properties: Record<string, any> = {
      Badge: { title: [{ text: { content: badgeName } }] },
      "Badge ID": { number: badge.badgeid },
      Niveau: { number: badge.level },
      XP: { number: badge.xp },
      "Rareté": { number: badge.scarcity },
      "Débloqué": { checkbox: true }, // GetBadges only returns earned badges
      Foil: { checkbox: isFoil },
      Type: { select: { name: badgeType } },
      ...(isGameBadge && badge.appid
        ? {
            "App ID": { number: badge.appid },
            "Page Steam": { url: getStorePage(badge.appid) },
          }
        : {}),
      ...(completionDate ? { Date: { date: { start: completionDate } } } : {}),
      ...(imageUrl ? { "Image (URL)": { url: imageUrl } } : {}),
    };

    const key = `${badge.badgeid}:${badge.level}`;
    const existingEntry = existingByKey.get(key);
    const needsCards = hasCardsData && !(existingEntry?.hasCards ?? false);

    if (existingEntry) {
      // Update properties + cover + icon
      await notionRetry(() =>
        notion.pages.update({
          page_id: existingEntry.pageId,
          properties: {
            ...properties,
            ...(needsCards ? { "Cartes ajoutées": { checkbox: true } } : {}),
          },
          ...(coverUrl
            ? { cover: { type: "external", external: { url: coverUrl } } }
            : {}),
          ...(imageUrl
            ? { icon: { type: "external", external: { url: imageUrl } } }
            : {}),
        })
      );
      // Append card blocks if not already there
      if (needsCards) {
        const cardBlocks = buildBadgeCardBlocks(
          allCards,
          ownedCardNames
        ) as BlockObjectRequest[];
        for (let i = 0; i < cardBlocks.length; i += 100) {
          await notionRetry(() =>
            notion.blocks.children.append({
              block_id: existingEntry.pageId,
              children: cardBlocks.slice(i, i + 100),
            })
          );
        }
      }
    } else {
      // Create new badge page, embed card blocks directly
      const cardBlocks = hasCardsData
        ? (buildBadgeCardBlocks(allCards, ownedCardNames) as BlockObjectRequest[])
        : [];
      await notionRetry(() =>
        notion.pages.create({
          parent: { type: "data_source_id", data_source_id: dbId },
          ...(coverUrl
            ? { cover: { type: "external", external: { url: coverUrl } } }
            : {}),
          ...(imageUrl
            ? { icon: { type: "external", external: { url: imageUrl } } }
            : {}),
          properties: {
            ...properties,
            "Cartes ajoutées": { checkbox: hasCardsData },
          },
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          children: cardBlocks as any,
        })
      );
    }
    synced++;
  });

  onProgress(`${synced} badges synchronisés.`);
  return synced;
}

/**
 * Build Notion blocks for the trading cards section inside a badge page.
 * Shows each card's image with a caption indicating owned (✅) or missing (❌).
 */
function buildBadgeCardBlocks(
  cards: TradingCard[],
  ownedNames: Set<string>
): BlockObjectRequest[] {
  const ownedCount = cards.filter((c) => ownedNames.has(c.name)).length;

  const blocks: BlockObjectRequest[] = [
    {
      type: "heading_3",
      heading_3: {
        rich_text: [
          {
            type: "text",
            text: {
              content: `Cartes — ${ownedCount}/${cards.length} possédées`,
            },
          },
        ],
        color: "default",
        is_toggleable: false,
      },
    },
  ];

  for (const card of cards) {
    const isOwned = ownedNames.has(card.name);
    // Use community subdomain (what Steam Community itself uses) with size suffix
    const cardImageUrl = `https://community.cloudflare.steamstatic.com/economy/image/${card.icon_url}/330x0`;
    blocks.push({
      type: "image",
      image: {
        type: "external",
        external: { url: cardImageUrl },
        caption: [
          {
            type: "text",
            text: { content: `${isOwned ? "✅" : "❌"} ${card.name}` },
            annotations: {
              bold: isOwned,
              italic: false,
              strikethrough: false,
              underline: false,
              code: false,
              color: isOwned ? "green" : "red",
            },
          },
        ],
      },
    });
  }

  return blocks;
}

// ─── Inventory sync ───────────────────────────────────────────────────────────

async function syncInventory(
  notion: Client,
  dbId: string,
  items: InventoryItem[],
  onProgress: (msg: string) => void
): Promise<number> {
  if (items.length === 0) return 0;

  // Aggregate by classid: keep first occurrence of the item metadata, count quantity
  const byClassId = new Map<
    string,
    { item: InventoryItem; quantity: number }
  >();
  for (const item of items) {
    const entry = byClassId.get(item.classid);
    if (entry) {
      entry.quantity++;
    } else {
      byClassId.set(item.classid, { item, quantity: 1 });
    }
  }
  const aggregated = Array.from(byClassId.values());

  const existing = await fetchAllDatabasePages(notion, dbId);
  const existingByClassId = new Map<string, string>();
  for (const page of existing) {
    const cidProp = page.properties["Class ID"];
    if (cidProp?.type === "rich_text") {
      const cid = cidProp.rich_text.map((t) => t.plain_text).join("");
      if (cid) existingByClassId.set(cid, page.id);
    }
  }

  // Normalise item type string to select option name
  function normaliseType(raw: string, source?: string): string {
    const r = raw.toLowerCase();
    if (/foil/i.test(r) && /trading card/i.test(r)) return "Foil Trading Card";
    if (/trading card/i.test(r)) return "Trading Card";
    if (/background/i.test(r)) return "Background";
    if (/emoticon/i.test(r)) return "Emoticon";
    if (/profile modifier/i.test(r)) return "Profile Modifier";
    if (/avatar frame/i.test(r)) return "Avatar Frame";
    if (/mini.profile/i.test(r)) return "Mini-Profile Background";
    if (/music kit/i.test(r)) return "Music Kit";
    if (/graffiti/i.test(r) || /spray/i.test(r)) return "Graffiti";
    if (/sticker/i.test(r)) return "Sticker";
    if (/agent/i.test(r)) return "Agent";
    if (/gloves|hand wraps/i.test(r)) return "Gloves";
    if (/★/.test(raw) || /knife|karambit|butterfly|bayonet|falchion|flip|gut|huntsman|navaja|paracord|shadow|skeleton|stiletto|talon|ursus/i.test(r)) return "Knife";
    if (/case/i.test(r) && !/key/i.test(r)) return "Case";
    if (/key/i.test(r)) return "Key";
    if (source === "CS2") return "Weapon Skin";
    return "Autre";
  }

  let synced = 0;
  await batchProcess(aggregated, 5, 1000, async ({ item, quantity }) => {
    const typeName = normaliseType(item.type, item.source);
    const gameLabel = item.source ?? "Autre";
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const properties: Record<string, any> = {
      Objet: { title: [{ text: { content: item.name } }] },
      Jeu: { select: { name: gameLabel } },
      "Class ID": { rich_text: [{ text: { content: item.classid } }] },
      Type: { select: { name: typeName } },
      Quantité: { number: quantity },
      "Image (URL)": { url: item.icon_url },
      Échangeable: { checkbox: item.tradable },
      Vendable: { checkbox: item.marketable },
    };

    const existingPageId = existingByClassId.get(item.classid);
    if (existingPageId) {
      await notionRetry(() =>
        notion.pages.update({
          page_id: existingPageId,
          properties,
          cover: { type: "external", external: { url: item.icon_url } },
        })
      );
    } else {
      await notionRetry(() =>
        notion.pages.create({
          parent: { type: "data_source_id", data_source_id: dbId },
          cover: { type: "external", external: { url: item.icon_url } },
          icon: { type: "external", external: { url: item.icon_url } },
          properties,
        })
      );
    }
    synced++;
  });

  onProgress(`${synced} types d'objets synchronisés (${items.length} total).`);
  return items.length;
}

async function syncWorkshop(
  notion: Client,
  dbId: string,
  items: WorkshopItem[],
  onProgress: (msg: string) => void
): Promise<number> {
  if (items.length === 0) return 0;

  const existing = await fetchAllDatabasePages(notion, dbId);
  const existingByFileId = new Map<string, string>();
  for (const page of existing) {
    const fidProp = page.properties["File ID"];
    if (fidProp?.type === "rich_text") {
      const fid = fidProp.rich_text.map((t: { plain_text: string }) => t.plain_text).join("");
      if (fid) existingByFileId.set(fid, page.id);
    }
  }

  let synced = 0;
  await batchProcess(items, 5, 1000, async (item) => {
    const workshopUrl = getWorkshopItemUrl(item.publishedfileid);
    const appId = item.consumer_appid || item.creator_appid;
    const createdDate = item.time_created
      ? new Date(item.time_created * 1000).toISOString().split("T")[0]
      : null;
    const updatedDate = item.time_updated
      ? new Date(item.time_updated * 1000).toISOString().split("T")[0]
      : null;
    const coverUrl = item.preview_url ?? getGameHeaderImageUrl(appId);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const properties: Record<string, any> = {
      Titre: { title: [{ text: { content: item.title.slice(0, 2000) } }] },
      "File ID": { rich_text: [{ text: { content: item.publishedfileid } }] },
      "App ID": { number: appId },
      "URL Workshop": { url: workshopUrl },
      ...(item.preview_url ? { "Preview (URL)": { url: item.preview_url } } : {}),
      ...(item.subscriptions != null ? { Abonnements: { number: item.subscriptions } } : {}),
      ...(item.favorited != null ? { Favoris: { number: item.favorited } } : {}),
      ...(item.views != null ? { Vues: { number: item.views } } : {}),
      ...(item.tags?.length
        ? {
            Tags: {
              multi_select: item.tags.map((t) => ({
                name: (t.display_name ?? t.tag).slice(0, 100),
              })),
            },
          }
        : {}),
      ...(createdDate ? { "Créé le": { date: { start: createdDate } } } : {}),
      ...(updatedDate ? { "Mis à jour le": { date: { start: updatedDate } } } : {}),
    };

    const existingPageId = existingByFileId.get(item.publishedfileid);
    if (existingPageId) {
      await notionRetry(() =>
        notion.pages.update({
          page_id: existingPageId,
          properties,
          cover: { type: "external", external: { url: coverUrl } },
        })
      );
    } else {
      await notionRetry(() =>
        notion.pages.create({
          parent: { type: "data_source_id", data_source_id: dbId },
          cover: { type: "external", external: { url: coverUrl } },
          properties,
        })
      );
    }
    synced++;
  });

  onProgress(`${synced} éléments Workshop synchronisés.`);
  return synced;
}

// ─── Groups sync ──────────────────────────────────────────────────────────────

async function syncGroups(
  notion: Client,
  dbId: string,
  groupIds: string[],
  onProgress: (msg: string) => void
): Promise<number> {
  if (groupIds.length === 0) return 0;

  const existing = await fetchAllDatabasePages(notion, dbId);
  const existingByGroupId = new Map<string, string>(); // groupId → pageId
  for (const page of existing) {
    const idProp = page.properties["Groupe ID"];
    if (idProp?.type === "rich_text") {
      const gid = idProp.rich_text.map((t: { plain_text: string }) => t.plain_text).join("");
      if (gid) existingByGroupId.set(gid, page.id);
    }
  }

  let synced = 0;
  await batchProcess(groupIds, 5, 600, async (groupId) => {
    const groupUrl = `https://steamcommunity.com/gid/${groupId}`;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const properties: Record<string, any> = {
      Groupe: { title: [{ text: { content: `Groupe ${groupId}` } }] },
      "Groupe ID": { rich_text: [{ text: { content: groupId } }] },
      "URL Steam": { url: groupUrl },
    };

    const existingPageId = existingByGroupId.get(groupId);
    if (existingPageId) {
      await notionRetry(() =>
        notion.pages.update({ page_id: existingPageId, properties })
      );
    } else {
      await notionRetry(() =>
        notion.pages.create({ parent: { type: "data_source_id", data_source_id: dbId }, properties })
      );
    }
    synced++;
  });

  onProgress(`${synced} groupes synchronisés.`);
  return synced;
}

// ─── Stats sync ───────────────────────────────────────────────────────────────

async function syncStats(
  notion: Client,
  dbId: string,
  statsData: Array<{ gameName: string; appId: number; stats: GameStatEntry[] }>,
  onProgress: (msg: string) => void
): Promise<number> {
  if (statsData.length === 0) return 0;

  const existing = await fetchAllDatabasePages(notion, dbId);
  const existingByKey = new Map<string, string>(); // "appId::statName" → pageId
  for (const page of existing) {
    const appIdProp = page.properties["App ID"];
    const statProp = page.properties["Stat"];
    const appId =
      appIdProp?.type === "number" ? (appIdProp.number ?? 0) : 0;
    const statName =
      statProp?.type === "title"
        ? statProp.title.map((t: { plain_text: string }) => t.plain_text).join("")
        : "";
    if (appId && statName) existingByKey.set(`${appId}::${statName}`, page.id);
  }

  const today = new Date().toISOString().split("T")[0];
  let total = 0;

  for (const { gameName, appId, stats } of statsData) {
    const capped = stats.slice(0, 100);
    await batchProcess(capped, 5, 800, async (stat) => {
      const key = `${appId}::${stat.name}`;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const properties: Record<string, any> = {
        Stat: { title: [{ text: { content: stat.name.slice(0, 2000) } }] },
        Jeu: { rich_text: [{ text: { content: gameName.slice(0, 2000) } }] },
        "App ID": { number: appId },
        Valeur: { number: stat.value },
        "Mis à jour": { date: { start: today } },
      };

      const existingPageId = existingByKey.get(key);
      if (existingPageId) {
        await notionRetry(() =>
          notion.pages.update({ page_id: existingPageId, properties })
        );
      } else {
        await notionRetry(() =>
          notion.pages.create({ parent: { type: "data_source_id", data_source_id: dbId }, properties })
        );
      }
      total++;
    });
  }

  onProgress(`${total} statistiques synchronisées.`);
  return total;
}

// ─── Community items sync ─────────────────────────────────────────────────────

async function syncCommunityItems(
  notion: Client,
  dbId: string,
  communityMap: Map<number, CommunityItem[]>,
  gameNameMap: Map<number, string>,
  onProgress: (msg: string) => void
): Promise<number> {
  if (communityMap.size === 0) return 0;

  // Flatten all items into one list with gameName attached
  const allItems: Array<CommunityItem & { gameName: string }> = [];
  for (const [appId, items] of communityMap) {
    const gameName = gameNameMap.get(appId) ?? `App ${appId}`;
    for (const item of items) {
      allItems.push({ ...item, gameName });
    }
  }

  if (allItems.length === 0) return 0;

  // Build a reverse map: classid → appId for O(1) lookup during sync
  const classIdToAppId = new Map<string, number>();
  for (const [appId, items] of communityMap) {
    for (const item of items) classIdToAppId.set(item.classid, appId);
  }

  // Fetch existing pages keyed by "appid::name"
  const existing = await fetchAllDatabasePages(notion, dbId);
  const existingByClassId = new Map<string, string>(); // classid → pageId
  for (const page of existing) {
    const nomProp = page.properties["Nom"];
    const appIdProp = page.properties["App ID"];
    // Key on classid stored via a rich_text "Class ID" field — but we don't
    // store classid directly, so key on "appid::name" to allow cheap upserts.
    const appId = appIdProp?.type === "number" ? (appIdProp.number ?? 0) : 0;
    const name =
      nomProp?.type === "title"
        ? nomProp.title.map((t) => t.plain_text).join("")
        : "";
    if (appId && name) existingByClassId.set(`${appId}::${name}`, page.id);
  }

  let synced = 0;
  await batchProcess(allItems, 5, 1200, async (item) => {
    const typeLabel = COMMUNITY_ITEM_TYPE_LABEL[item.type];
    const imageUrl = `https://community.cloudflare.steamstatic.com/economy/image/${item.icon_url}/330x0`;
    const coverUrl = imageUrl;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const properties: Record<string, any> = {
      Nom:           { title: [{ text: { content: item.name } }] },
      Jeu:           { rich_text: [{ text: { content: item.gameName } }] },
      Type:          { select: { name: typeLabel } },
      "Image (URL)": { url: imageUrl },
      "Lien Marché": { url: item.market_url },
    };

    const appId = classIdToAppId.get(item.classid) ?? 0;
    if (appId) {
      properties["App ID"]   = { number: appId };
      properties["Page Jeu"] = { url: getStorePage(appId) };
    }

    const key = `${appId}::${item.name}`;
    const existingPageId = existingByClassId.get(key);

    if (existingPageId) {
      await notionRetry(() =>
        notion.pages.update({
          page_id: existingPageId,
          properties,
          cover: { type: "external", external: { url: coverUrl } },
        })
      );
    } else {
      await notionRetry(() =>
        notion.pages.create({
          parent: { type: "data_source_id", data_source_id: dbId },
          cover: { type: "external", external: { url: coverUrl } },
          icon: { type: "external", external: { url: imageUrl } },
          properties,
        })
      );
    }
    synced++;
    if (synced % 50 === 0) onProgress(`${synced}/${allItems.length} objets de communauté synchronisés...`);
  });

  onProgress(`${synced} objets de communauté synchronisés.`);
  return synced;
}

// ─── Community items: blocks embedded in game library pages ──────────────────

const COMMUNITY_TYPE_EMOJI: Record<string, string> = {
  card:             "🃏",
  foil_card:        "✨",
  background:       "🖼️",
  emoticon:         "😊",
  booster:          "📦",
  profile_modifier: "🎨",
  avatar_frame:     "🔲",
  chat_sticker:     "💬",
  mini_background:  "🗂️",
  animated_avatar:  "🎭",
};

const COMMUNITY_TYPE_ORDER = [
  "card", "foil_card", "background", "emoticon", "booster",
  "profile_modifier", "avatar_frame", "chat_sticker", "mini_background", "animated_avatar",
] as const;

function buildCommunityItemBlocks(items: CommunityItem[]): BlockObjectRequest[] {
  if (items.length === 0) return [];

  // Group by type
  const byType = new Map<string, CommunityItem[]>();
  for (const item of items) {
    if (!byType.has(item.type)) byType.set(item.type, []);
    byType.get(item.type)!.push(item);
  }

  const blocks: BlockObjectRequest[] = [
    {
      type: "heading_3",
      heading_3: {
        rich_text: [{ type: "text", text: { content: `Objets de Communauté (${items.length})` } }],
        color: "default",
        is_toggleable: false,
      },
    },
  ];

  for (const type of COMMUNITY_TYPE_ORDER) {
    const typeItems = byType.get(type);
    if (!typeItems || typeItems.length === 0) continue;

    const label = COMMUNITY_ITEM_TYPE_LABEL[type];
    const emoji = COMMUNITY_TYPE_EMOJI[type] ?? "🃏";

    blocks.push({
      type: "heading_3",
      heading_3: {
        rich_text: [{ type: "text", text: { content: `${emoji} ${label} (${typeItems.length})` } }],
        color: "default",
        is_toggleable: false,
      },
    });

    for (const item of typeItems) {
      const imageUrl = `https://community.cloudflare.steamstatic.com/economy/image/${item.icon_url}/330x0`;
      blocks.push({
        type: "image",
        image: {
          type: "external",
          external: { url: imageUrl },
          caption: [
            {
              type: "text",
              text: { content: item.name, link: { url: item.market_url } },
              annotations: {
                bold: false, italic: false, strikethrough: false,
                underline: false, code: false, color: "default",
              },
            },
          ],
        },
      });
    }
  }

  return blocks;
}

// ─── Community items: inline database inside game pages ──────────────────────

function buildCommunityItemInlineDbSchema() {
  return {
    Nom:           { title: {} },
    Type:          {
      select: {
        options: [
          { name: "Carte à échanger" },
          { name: "Carte Foil" },
          { name: "Fond de profil" },
          { name: "Émoticône" },
          { name: "Pack Booster" },
          { name: "Modificateur de profil" },
          { name: "Cadre d'avatar" },
          { name: "Sticker de chat" },
          { name: "Mini fond de profil" },
          { name: "Avatar animé" },
        ],
      },
    },
    "Lien Marché": { url: {} },
    "Image (URL)": { url: {} },
    classid:       { rich_text: {} },
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function buildCommunityItemInlinePageProperties(item: CommunityItem): Record<string, any> {
  const imageUrl = `https://community.cloudflare.steamstatic.com/economy/image/${item.icon_url}/330x0`;
  return {
    Nom:           { title: [{ text: { content: item.name } }] },
    Type:          { select: { name: COMMUNITY_ITEM_TYPE_LABEL[item.type] } },
    "Lien Marché": { url: item.market_url },
    "Image (URL)": { url: imageUrl },
    classid:       { rich_text: [{ text: { content: item.classid } }] },
  };
}

/**
 * Create or update the inline "Objets de Communauté" database inside a game page.
 * Mirrors syncGameDlcDatabase — upserts rows, never deletes.
 * Returns the data source ID.
 */
async function syncGameCommunityDatabase(
  notion: Client,
  gamePageId: string,
  items: CommunityItem[],
  existingCommunityDbId?: string
): Promise<string> {
  // 1. Resolve existing DB ID (data source or legacy database container)
  let dbId = existingCommunityDbId;

  if (dbId) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const ds = await notionRetry(() => notion.dataSources.retrieve({ data_source_id: dbId! })) as any;
      if (ds.archived || ds.in_trash) dbId = undefined;
    } catch {
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const db = await notionRetry(() => notion.databases.retrieve({ database_id: dbId! })) as any;
        const dsId: string | undefined = db.data_sources?.[0]?.id;
        if (db.archived || db.in_trash || !dsId) dbId = undefined;
        else dbId = dsId;
      } catch {
        dbId = undefined;
      }
    }
  }

  // 2. Create if absent
  if (!dbId) {
    const db = await notionRetry(() =>
      notion.databases.create({
        parent: { type: "page_id", page_id: gamePageId },
        is_inline: true,
        title: [{ type: "text", text: { content: "Objets de Communauté" } }],
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        initial_data_source: { properties: buildCommunityItemInlineDbSchema() } as any,
      })
    );
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const communityDsId: string | undefined = (db as any).data_sources?.[0]?.id;
    if (communityDsId) {
      dbId = communityDsId;
    } else {
      const ds = await notionRetry(() =>
        notion.dataSources.create({
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          parent: { type: "database_id", database_id: db.id } as any,
          title: [{ type: "text", text: { content: "Objets de Communauté" } }],
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          properties: buildCommunityItemInlineDbSchema() as any,
        })
      );
      dbId = ds.id;
    }
  } else {
    await addMissingDatabaseProperties(notion, dbId, buildCommunityItemInlineDbSchema());
  }

  // 3. Fetch existing rows keyed by classid
  const existingPages = await fetchAllDatabasePages(notion, dbId);
  const existingByClassId = new Map<string, string>(); // classid → pageId
  for (const page of existingPages) {
    const prop = page.properties["classid"];
    if (prop?.type === "rich_text" && prop.rich_text.length > 0) {
      existingByClassId.set(prop.rich_text[0].plain_text, page.id);
    }
  }

  // 4. Upsert each item (3 concurrent, 600 ms between batches)
  await batchProcess(items, 3, 600, async (item) => {
    const props = buildCommunityItemInlinePageProperties(item);
    const coverUrl = `https://community.cloudflare.steamstatic.com/economy/image/${item.icon_url}/330x0`;
    const existingPageId = existingByClassId.get(item.classid);

    if (existingPageId) {
      await notionRetry(() =>
        notion.pages.update({
          page_id: existingPageId,
          properties: props,
          cover: { type: "external", external: { url: coverUrl } },
        })
      );
    } else {
      await notionRetry(() =>
        notion.pages.create({
          parent: { type: "data_source_id", data_source_id: dbId! },
          properties: props,
          cover: { type: "external", external: { url: coverUrl } },
        })
      );
    }
  });

  return dbId!;
}

/**
 * For each game page in the library that has community items, create or update
 * an inline "Objets de Communauté" database (mirrors the DLC database approach).
 */
async function addCommunityBlocksToGamePages(
  notion: Client,
  libraryDbId: string,
  communityMap: Map<number, CommunityItem[]>,
  onProgress: (msg: string) => void
): Promise<void> {
  if (communityMap.size === 0) return;

  const pages = await fetchAllDatabasePages(notion, libraryDbId);

  // Process every page whose appId is in communityMap
  const toProcess = pages.filter((page) => {
    const appIdProp = page.properties["App ID"];
    if (appIdProp?.type !== "number" || !appIdProp.number) return false;
    return communityMap.has(appIdProp.number);
  });

  if (toProcess.length === 0) return;
  onProgress(`Enrichissement de ${toProcess.length} pages de jeux avec les objets de communauté...`);

  let added = 0;
  await batchProcess(toProcess, 2, 1500, async (page) => {
    const appIdProp = page.properties["App ID"] as { type: "number"; number: number };
    const appId = appIdProp.number;
    const items = communityMap.get(appId)!;

    // ── Step A: append image blocks (first sync only, guarded by "Communauté v1") ──
    const hasImageBlocks =
      page.properties["Communauté v1"]?.type === "checkbox" &&
      (page.properties["Communauté v1"] as { type: "checkbox"; checkbox: boolean }).checkbox;

    if (!hasImageBlocks) {
      const blocks = buildCommunityItemBlocks(items);
      if (blocks.length > 0) {
        try {
          for (let i = 0; i < blocks.length; i += 100) {
            await notionRetry(() =>
              notion.blocks.children.append({
                block_id: page.id,
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                children: blocks.slice(i, i + 100) as any,
              })
            );
          }
        } catch (err) {
          syncLog(`[Community] appId=${appId} — ERREUR ajout blocs images: ${String(err)}`);
        }
      }
    }

    // ── Step B: create/update inline database (every sync) ──────────────────
    const communityDbProp = page.properties["Community DB"];
    const existingCommunityDbId =
      communityDbProp?.type === "rich_text" && communityDbProp.rich_text.length > 0
        ? communityDbProp.rich_text[0].plain_text
        : undefined;

    try {
      const communityDbId = await syncGameCommunityDatabase(
        notion,
        page.id,
        items,
        existingCommunityDbId
      );

      await notionRetry(() =>
        notion.pages.update({
          page_id: page.id,
          properties: {
            "Communauté v1": { checkbox: true },
            "Communauté v2": { checkbox: true },
            "Nb objets communauté": { number: items.length },
            "Community DB": { rich_text: [{ text: { content: communityDbId } }] },
          },
        })
      );
      syncLog(`[Community] appId=${appId} — OK (${items.length} objets, dbId=${communityDbId})`);
    } catch (err) {
      syncLog(`[Community] appId=${appId} — ERREUR DB: ${String(err)}`);
      return;
    }

    added++;
    if (added % 5 === 0) onProgress(`${added}/${toProcess.length} pages enrichies...`);
  });

  onProgress(`${added} pages de jeux enrichies avec les objets de communauté.`);
}

// ─── Schema migration ─────────────────────────────────────────────────────────

async function addMissingDatabaseProperties(
  notion: Client,
  databaseId: string,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  desiredSchema: Record<string, any>
): Promise<void> {
  try {
    const ds = await notion.dataSources.retrieve({ data_source_id: databaseId });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const existing = ds.properties as Record<string, any>;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const updateProps: Record<string, any> = {};

    // In Notion every data source has exactly ONE title property.
    // When created fresh it's often called "Name".  If our schema defines a
    // different name for the title column we must RENAME it first.
    const existingTitleKey = Object.entries(existing)
      .find(([, v]) => v?.type === "title")?.[0];
    const desiredTitleKey = Object.entries(desiredSchema)
      .find(([, v]) => typeof v === "object" && v !== null && "title" in v)?.[0];

    // Track the set of names that will exist after the update
    const effectiveKeys = new Set(Object.keys(existing));

    if (
      existingTitleKey &&
      desiredTitleKey &&
      existingTitleKey !== desiredTitleKey &&
      !effectiveKeys.has(desiredTitleKey)
    ) {
      // Rename "Name" → desired title key (e.g. "Badge", "Jeu", …)
      updateProps[existingTitleKey] = { name: desiredTitleKey, type: "title", title: {} };
      effectiveKeys.delete(existingTitleKey);
      effectiveKeys.add(desiredTitleKey);
    }

    // Add every property that is not yet present
    for (const [key, value] of Object.entries(desiredSchema)) {
      // Skip the title column — handled above
      const isTitle = typeof value === "object" && value !== null && "title" in value;
      if (!isTitle && !effectiveKeys.has(key)) {
        updateProps[key] = value;
        effectiveKeys.add(key);
      }
    }

    if (Object.keys(updateProps).length > 0) {
      await notion.dataSources.update({
        data_source_id: databaseId,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        properties: updateProps as any,
      });
    }
  } catch (err) {
    // Non-critical — log but do not abort the sync
    syncLog(`[WARN] addMissingDatabaseProperties(${databaseId}): ${(err as Error)?.message ?? err}`);
  }
}

// ─── Utilities ────────────────────────────────────────────────────────────────

async function fetchAllDatabasePages(
  notion: Client,
  databaseId: string
): Promise<PageObjectResponse[]> {
  const pages: PageObjectResponse[] = [];
  let cursor: string | undefined;
  let pageIndex = 0;

  do {
    const response = await notionRetry(() =>
      notion.dataSources.query({
        data_source_id: databaseId,
        page_size: 50,
        start_cursor: cursor,
      })
    );
    for (const result of response.results) {
      if (result.object === "page") {
        pages.push(result as PageObjectResponse);
      }
    }
    cursor = response.has_more
      ? (response.next_cursor ?? undefined)
      : undefined;
    pageIndex++;
    // Small delay between pagination requests to avoid rendering timeout
    if (cursor) await sleep(300);
  } while (cursor);

  return pages;
}

async function batchProcess<T>(
  items: T[],
  batchSize: number,
  delayMs: number,
  processor: (item: T) => Promise<void>
): Promise<void> {
  for (let i = 0; i < items.length; i += batchSize) {
    const batch = items.slice(i, i + batchSize);
    await Promise.all(batch.map(processor));
    if (i + batchSize < items.length) {
      await sleep(delayMs);
    }
  }
}

async function notionRetry<T>(fn: () => Promise<T>): Promise<T> {
  const MAX_ATTEMPTS = 6;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    try {
      return await fn();
    } catch (err) {
      const status = (err as { status?: number }).status;
      const message = (err as { message?: string }).message ?? "";

      const isRateLimit = status === 429;
      // Notion "response time budget exceeded" comes as 504/502/503 or internal_server_error
      const isTimeout =
        status === 504 ||
        status === 502 ||
        status === 503 ||
        message.includes("response time budget") ||
        message.includes("timed out");

      if (isRateLimit || isTimeout) {
        const base = isRateLimit ? 2000 : 3000;
        const delay = base * Math.pow(2, attempt); // exponential backoff
        await sleep(Math.min(delay, 30000)); // cap at 30s
        continue;
      }
      throw err;
    }
  }
  return fn(); // final attempt, let it throw
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

