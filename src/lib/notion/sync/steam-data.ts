/**
 * Gathers everything the synchronisation needs from Steam, before anything is written to Notion.
 * Independent sources hit different Steam hosts, so they are fetched in parallel.
 */

import {
  getBulkAppDetails,
  getBulkCommunityItems,
  getCurrentPlayerCount,
  getDlcForApps,
  getFriendCount,
  getFriendList,
  getInventoryItems,
  getOwnedGames,
  getPlayerBadges,
  getPlayerBans,
  getPlayerGroups,
  getRecentlyPlayedGames,
  getSteamLevel,
  getUserStatsForGame,
  getWishlist,
  getWorkshopItems,
  type AppDetails,
  type CommunityItem,
  type DlcDetail,
  type InventoryItem,
  type OwnedGame,
  type PlayerBadgesData,
  type PlayerBans,
  type RecentlyPlayedGame,
  type WishlistItem,
  type WorkshopItem,
} from "@/lib/steam/api";
import {
  getBulkSteamapisAppDetails,
  getSteamapisGroups,
  hasSteamapisKey,
  type SteamapisAppDetails,
} from "@/lib/steam/steamapis";
import { mapLimit } from "@/lib/infra/http";
import { getStoreItems } from "@/lib/steam/store";
import { getTagNames } from "@/lib/steam/tags";
import type { StoreExtras } from "@/lib/notion/sync/item-properties";
import type { NotionSyncConfig } from "@/lib/config/sync-config";
import { fetchAchievementsForGames, type GameAchievements } from "@/lib/notion/sync/achievements";
import type { GameStats } from "@/lib/notion/sync/collections";
import { enrichFriends, type EnrichedFriend } from "@/lib/notion/sync/friends";

export interface SteamData {
  ownedGames: OwnedGame[];
  recentGames: RecentlyPlayedGame[];
  steamLevel: number;
  friendCount: number;
  bans: PlayerBans | null;
  wishlist: WishlistItem[];
  storeDetails: Map<number, AppDetails>;
  storeExtras: StoreExtras;
  steamapisDetails: Map<number, SteamapisAppDetails>;
  playerCounts: Map<number, number>;
  achievements: Map<number, GameAchievements>;
  dlcDetails: Map<number, DlcDetail[]>;
  community: Map<number, CommunityItem[]>;
  playerBadges: PlayerBadgesData | null;
  friends: EnrichedFriend[];
  workshopItems: WorkshopItem[];
  groups: string[];
  inventoryItems: InventoryItem[];
  stats: GameStats[];
}

type Report = (message: string) => void;

const MAX_FRIENDS = 200;
const MAX_STATS_GAMES = 20;
const MAX_STEAMAPIS_GAMES = 50;
const THIRTY_DAYS_SECONDS = 30 * 24 * 3600;

async function fetchStoreDetails(
  ownedGames: OwnedGame[],
  wishlist: WishlistItem[],
  cfg: NotionSyncConfig,
  report: Report
): Promise<Map<number, AppDetails>> {
  if (!cfg.library.enabled && !cfg.wishlist.enabled) return new Map();

  report("Récupération des métadonnées Store (tous les jeux)...");
  const appIds = storeAppIds(ownedGames, wishlist, cfg);
  const details = await getBulkAppDetails(appIds, report, cfg.store);
  report(`Métadonnées récupérées pour ${details.size}/${appIds.length} jeux.`);
  return details;
}

function storeAppIds(ownedGames: OwnedGame[], wishlist: WishlistItem[], cfg: NotionSyncConfig): number[] {
  return [
    ...new Set([
      ...(cfg.library.enabled ? ownedGames.map((g) => g.appid) : []),
      ...(cfg.wishlist.enabled ? wishlist.map((w) => w.appid) : []),
    ]),
  ];
}

/**
 * Tags, reviews, Steam Deck verdict and image assets from the batch store request (100 games per
 * call), and the table of tag names. Both are optional: without them the sync still writes everything else.
 */
async function fetchStoreExtras(
  ownedGames: OwnedGame[],
  wishlist: WishlistItem[],
  cfg: NotionSyncConfig
): Promise<StoreExtras> {
  const appIds = storeAppIds(ownedGames, wishlist, cfg);
  if (appIds.length === 0) return { items: new Map(), tagNames: new Map(), maxTags: 0 };

  const [items, tagNames] = await Promise.all([
    getStoreItems(appIds, cfg.store).catch(() => new Map()),
    cfg.store.maxTags > 0 ? getTagNames(cfg.store.language).catch(() => new Map<number, string>()) : new Map<number, string>(),
  ]);
  return { items, tagNames, maxTags: cfg.store.maxTags };
}

/** Richer app details through steamapis.com, for the games played recently. */
async function fetchSteamapisDetails(
  ownedGames: OwnedGame[],
  recentGames: RecentlyPlayedGame[],
  cfg: NotionSyncConfig,
  report: Report
): Promise<Map<number, SteamapisAppDetails>> {
  if (!cfg.library.enabled || !hasSteamapisKey()) return new Map();

  const since = Math.floor(Date.now() / 1000) - THIRTY_DAYS_SECONDS;
  const appIds = [
    ...new Set([
      ...recentGames.map((g) => g.appid),
      ...ownedGames.filter((g) => g.rtime_last_played && g.rtime_last_played > since).map((g) => g.appid),
    ]),
  ].slice(0, MAX_STEAMAPIS_GAMES);
  if (appIds.length === 0) return new Map();

  const details = await getBulkSteamapisAppDetails(appIds);
  if (details.size > 0) report(`Données enrichies steamapis.com pour ${details.size} jeux.`);
  return details;
}

async function fetchPlayerCounts(
  recentGames: RecentlyPlayedGame[],
  cfg: NotionSyncConfig
): Promise<Map<number, number>> {
  const counts = new Map<number, number>();
  if (!cfg.library.enabled || recentGames.length === 0) return counts;

  const values = await mapLimit(recentGames, 5, (g) => getCurrentPlayerCount(g.appid).catch(() => 0));
  recentGames.forEach((g, i) => {
    if (values[i] > 0) counts.set(g.appid, values[i]);
  });
  return counts;
}

async function fetchAchievements(
  steamId: string,
  ownedGames: OwnedGame[],
  cfg: NotionSyncConfig,
  report: Report
): Promise<Map<number, GameAchievements>> {
  if (!cfg.achievements.enabled) return new Map();

  const limit = cfg.achievements.mode === "all" ? 200 : 50;
  const games = ownedGames
    .filter((g) => g.has_community_visible_stats && g.playtime_forever > 0)
    .sort((a, b) => (b.rtime_last_played ?? 0) - (a.rtime_last_played ?? 0))
    .slice(0, limit);
  report(`Récupération des succès pour ${games.length} jeux...`);
  return fetchAchievementsForGames(steamId, games, report);
}

/** Names, prices and release dates of every DLC, resolved from the DLC ids of the store metadata. */
async function fetchDlcDetails(
  ownedGames: OwnedGame[],
  storeDetails: Map<number, AppDetails>,
  cfg: NotionSyncConfig,
  report: Report
): Promise<Map<number, DlcDetail[]>> {
  if (!cfg.library.enabled) return new Map();

  const dlcIdsByGame = new Map<number, number[]>();
  for (const game of ownedGames) {
    const dlc = storeDetails.get(game.appid)?.dlc;
    if (dlc && dlc.length > 0) dlcIdsByGame.set(game.appid, dlc);
  }
  if (dlcIdsByGame.size === 0) return new Map();

  report(`Récupération des DLC pour ${dlcIdsByGame.size} jeux...`);
  const details = await getDlcForApps(dlcIdsByGame, cfg.store);
  report(`DLC récupérés pour ${details.size} jeux.`);
  return details;
}

/** Community items of the most played games, for the game pages and/or the global database. */
async function fetchCommunityItems(
  steamId: string,
  ownedGames: OwnedGame[],
  cfg: NotionSyncConfig,
  report: Report
): Promise<Map<number, CommunityItem[]>> {
  const wanted = (cfg.library.enabled && cfg.library.includeCommunityItems) || cfg.communityItems.enabled;
  if (!wanted) return new Map();

  const appIds = ownedGames
    .filter((g) => g.playtime_forever > 0)
    .sort((a, b) => b.playtime_forever - a.playtime_forever)
    .slice(0, cfg.communityItems.maxGames)
    .map((g) => g.appid);
  if (appIds.length === 0) return new Map();

  report(`Récupération des objets de communauté pour ${appIds.length} jeux...`);
  const items = await getBulkCommunityItems(appIds, report, steamId);
  const total = [...items.values()].reduce((sum, list) => sum + list.length, 0);
  report(`${total} objets de communauté pour ${items.size} jeux.`);
  return items;
}

/** In-game statistics (kills, rounds...) of the recently played games that expose some. */
async function fetchGameStats(
  steamId: string,
  recentGames: RecentlyPlayedGame[],
  report: Report
): Promise<GameStats[]> {
  const candidates = recentGames.filter((g) => g.has_community_visible_stats).slice(0, MAX_STATS_GAMES);
  if (candidates.length === 0) return [];

  report(`Récupération des statistiques in-game pour ${candidates.length} jeux...`);
  const results = await mapLimit(candidates, 3, async (game): Promise<GameStats | null> => {
    try {
      const data = await getUserStatsForGame(steamId, game.appid);
      return data?.stats && data.stats.length > 0
        ? { gameName: data.gameName, appId: game.appid, stats: data.stats }
        : null;
    } catch {
      // Non-critical: stats may be private or unavailable
      return null;
    }
  });
  const stats = results.filter((s): s is GameStats => s !== null);
  if (stats.length > 0) report(`Statistiques récupérées pour ${stats.length} jeux.`);
  return stats;
}

export async function collectSteamData(steamId: string, cfg: NotionSyncConfig, report: Report): Promise<SteamData> {
  report("Récupération des données Steam...");
  const [ownedGames, recentGames, steamLevel, friendCount, bans, wishlist] = await Promise.all([
    getOwnedGames(steamId),
    getRecentlyPlayedGames(steamId),
    getSteamLevel(steamId),
    getFriendCount(steamId),
    getPlayerBans(steamId),
    cfg.wishlist.enabled ? getWishlist(steamId) : Promise.resolve<WishlistItem[]>([]),
  ]);
  report(`${ownedGames.length} jeux · ${recentGames.length} récents · Niveau ${steamLevel}`);

  const storeTask = fetchStoreDetails(ownedGames, wishlist, cfg, report);
  const [storeDetails, storeExtras, steamapisDetails, playerCounts, achievements, dlcDetails, community] = await Promise.all([
    storeTask,
    fetchStoreExtras(ownedGames, wishlist, cfg),
    fetchSteamapisDetails(ownedGames, recentGames, cfg, report),
    fetchPlayerCounts(recentGames, cfg),
    fetchAchievements(steamId, ownedGames, cfg, report),
    storeTask.then((store) => fetchDlcDetails(ownedGames, store, cfg, report)),
    fetchCommunityItems(steamId, ownedGames, cfg, report),
  ]);

  report("Récupération badges, amis, groupes, workshop...");
  const [playerBadges, rawFriends, workshopItems, groups] = await Promise.all([
    cfg.badges.enabled ? getPlayerBadges(steamId) : Promise.resolve<PlayerBadgesData | null>(null),
    cfg.friends.enabled ? getFriendList(steamId) : Promise.resolve([]),
    cfg.workshop.enabled ? getWorkshopItems(steamId) : Promise.resolve<WorkshopItem[]>([]),
    cfg.groups.enabled
      ? hasSteamapisKey()
        ? getSteamapisGroups(steamId)
        : getPlayerGroups(steamId)
      : Promise.resolve<string[]>([]),
  ]);
  if (groups.length > 0) report(`${groups.length} groupes Steam récupérés.`);

  // The inventory has its own pagination and rate limit: fetched on its own
  let inventoryItems: InventoryItem[] = [];
  if (cfg.inventory.enabled) {
    report("Récupération de l'inventaire Steam...");
    inventoryItems = await getInventoryItems(steamId);
    report(
      inventoryItems.length > 0
        ? `${inventoryItems.length} objet(s) trouvé(s) dans l'inventaire.`
        : "Inventaire vide ou privé, ignoré."
    );
  }

  const stats = cfg.stats.enabled ? await fetchGameStats(steamId, recentGames, report) : [];

  const friends = await enrichFriends(rawFriends.slice(0, MAX_FRIENDS));
  if (friends.length > 0) report(`${friends.length} amis récupérés.`);

  return {
    ownedGames,
    recentGames,
    steamLevel,
    friendCount,
    bans,
    wishlist,
    storeDetails,
    storeExtras,
    steamapisDetails,
    playerCounts,
    achievements,
    dlcDetails,
    community,
    playerBadges,
    friends,
    workshopItems,
    groups,
    inventoryItems,
    stats,
  };
}
