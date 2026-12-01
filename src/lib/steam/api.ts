/**
 * Steam Web API client.
 * Covers all major player data endpoints.
 */

import { syncLog } from "@/lib/infra/logger";
import { cached, peekCache, storeCache, HOUR, DAY, MINUTE } from "@/lib/infra/cache";
import { createPacer, fetchJson, fetchRetry, mapLimit, readJson } from "@/lib/infra/http";
import { DEFAULT_STORE_LOCALE, localeKey, type StoreLocale } from "@/lib/config/store-locale";
import { getStoreItem, getStoreItems, storeItemToAppDetails, type StoreImage } from "@/lib/steam/store";
import { consumeSteamApiCall } from "@/lib/steam/quota";

const STEAM_API_BASE = "https://api.steampowered.com";

function key(): string {
  const k = process.env.STEAM_API_KEY;
  if (!k) throw new Error("STEAM_API_KEY is not configured");
  return k;
}

// ─── Types ───────────────────────────────────────────────────────────────────

export interface OwnedGame {
  appid: number;
  name: string;
  playtime_forever: number;          // minutes total
  playtime_2weeks?: number;          // minutes in last 2 weeks
  img_icon_url: string;
  rtime_last_played?: number;        // unix timestamp
  has_community_visible_stats?: boolean;
  playtime_windows_forever?: number;
  playtime_mac_forever?: number;
  playtime_linux_forever?: number;
  playtime_deck_forever?: number;
}

export interface RecentlyPlayedGame {
  appid: number;
  name: string;
  playtime_2weeks: number;           // minutes
  playtime_forever: number;          // minutes
  img_icon_url: string;
  playtime_windows_forever?: number;
  playtime_mac_forever?: number;
  playtime_linux_forever?: number;
  has_community_visible_stats?: boolean;
}

export interface PlayerAchievement {
  apiname: string;
  achieved: number;                  // 0 or 1
  unlocktime: number;                // unix timestamp (0 if locked)
  name?: string;                     // display name (from schema)
  description?: string;             // description (from schema)
}

export interface GameAchievementSchema {
  name: string;                      // api name (key)
  displayName: string;
  description?: string;
  icon: string;
  icongray: string;
  hidden?: number;
}

export interface PlayerBans {
  SteamId: string;
  CommunityBanned: boolean;
  VACBanned: boolean;
  NumberOfVACBans: number;
  DaysSinceLastBan: number;
  NumberOfGameBans: number;
  EconomyBan: string;
}

export interface SteamPlayerSummary {
  steamid: string;
  personaname: string;
  avatarfull: string;
  profileurl: string;
  personastate: number;              // 0=Offline, 1=Online, 2=Busy, 3=Away, 4=Snooze, 5=Looking to trade, 6=Looking to play
  communityvisibilitystate: number;  // 1=Private, 3=Public
  lastlogoff?: number;
  timecreated?: number;              // account creation unix timestamp
  loccountrycode?: string;
  realname?: string;
  primaryclanid?: string;
}

// ─── URL helpers ─────────────────────────────────────────────────────────────

export function getGameHeaderImageUrl(appId: number): string {
  return `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${appId}/header.jpg`;
}

export function getGameHeroImageUrl(appId: number): string {
  return `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${appId}/library_hero.jpg`;
}

export function getGameCapsuleImageUrl(appId: number): string {
  return `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${appId}/capsule_616x353.jpg`;
}

export function getStorePage(appId: number): string {
  return `https://store.steampowered.com/app/${appId}`;
}

export function getGameIconUrl(appId: number, iconHash: string): string {
  if (!iconHash) return "";
  return `https://media.steampowered.com/steamcommunity/public/images/apps/${appId}/${iconHash}.jpg`;
}

export function minutesToHours(minutes: number): number {
  return Math.round((minutes / 60) * 10) / 10;
}

export function getPersonaStateLabel(state: number): string {
  const states: Record<number, string> = {
    0: "Hors ligne",
    1: "En ligne",
    2: "Occupé",
    3: "Absent",
    4: "Somnolent",
    5: "Cherche à échanger",
    6: "Cherche à jouer",
  };
  return states[state] ?? "Inconnu";
}

// ─── Internal fetch helper ────────────────────────────────────────────────────

async function steamFetch<T>(
  path: string,
  params: Record<string, string>,
  useKey = true
): Promise<T | null> {
  const url = new URL(`${STEAM_API_BASE}/${path}`);
  if (useKey) url.searchParams.set("key", key());
  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, v);
  }

  consumeSteamApiCall();
  return fetchJson<T>(url.toString());
}

// ─── Player data ─────────────────────────────────────────────────────────────

/** Full public profile for one or more Steam IDs. */
export async function getPlayerSummaries(
  steamIds: string[]
): Promise<SteamPlayerSummary[]> {
  const data = await steamFetch<{
    response?: { players?: SteamPlayerSummary[] };
  }>("ISteamUser/GetPlayerSummaries/v2/", {
    steamids: steamIds.join(","),
  });
  return data?.response?.players ?? [];
}

/** All games owned by the user, with playtime and app metadata. */
export async function getOwnedGames(steamId: string): Promise<OwnedGame[]> {
  const data = await steamFetch<{
    response?: { games?: OwnedGame[]; game_count?: number };
  }>("IPlayerService/GetOwnedGames/v1/", {
    steamid: steamId,
    include_appinfo: "1",
    include_played_free_games: "1",
    include_extended_appinfo: "1",
  });
  return data?.response?.games ?? [];
}

/** Games played in the last 2 weeks (up to 20). */
export async function getRecentlyPlayedGames(
  steamId: string
): Promise<RecentlyPlayedGame[]> {
  const data = await steamFetch<{
    response?: { games?: RecentlyPlayedGame[] };
  }>("IPlayerService/GetRecentlyPlayedGames/v1/", {
    steamid: steamId,
    count: "20",
  });
  return data?.response?.games ?? [];
}

/** Current Steam level of the user. */
export async function getSteamLevel(steamId: string): Promise<number> {
  const data = await steamFetch<{
    response?: { player_level?: number };
  }>("IPlayerService/GetSteamLevel/v1/", { steamid: steamId });
  return data?.response?.player_level ?? 0;
}

/** Number of Steam friends. Returns -1 if the friends list is private. */
export async function getFriendCount(steamId: string): Promise<number> {
  const data = await steamFetch<{
    friendslist?: { friends?: unknown[] };
  }>("ISteamUser/GetFriendList/v1/", {
    steamid: steamId,
    relationship: "friend",
  });
  if (!data) return -1; // private profile
  return data?.friendslist?.friends?.length ?? 0;
}

/** VAC, community and game ban status for a player. */
export async function getPlayerBans(
  steamId: string
): Promise<PlayerBans | null> {
  const data = await steamFetch<{ players?: PlayerBans[] }>(
    "ISteamUser/GetPlayerBans/v1/",
    { steamids: steamId }
  );
  return data?.players?.[0] ?? null;
}

/** All achievements for a specific game, with unlock status and timestamps. */
export async function getPlayerAchievements(
  steamId: string,
  appId: number
): Promise<PlayerAchievement[]> {
  const data = await steamFetch<{
    playerstats?: {
      success?: boolean;
      achievements?: PlayerAchievement[];
    };
  }>("ISteamUserStats/GetPlayerAchievements/v1/", {
    steamid: steamId,
    appid: appId.toString(),
    l: "english",
  });
  if (!data?.playerstats?.success) return [];
  return data.playerstats.achievements ?? [];
}

/**
 * Achievement schema (display names, descriptions, icons) for a game.
 * Returns a map keyed by the achievement api name.
 */
export async function getGameAchievementSchema(
  appId: number
): Promise<Record<string, GameAchievementSchema>> {
  return cached(`achievement-schema:${appId}`, DAY, async () => {
    const data = await steamFetch<{
      game?: {
        availableGameStats?: { achievements?: GameAchievementSchema[] };
      };
    }>("ISteamUserStats/GetSchemaForGame/v2/", {
      appid: appId.toString(),
      l: "english",
    });
    if (!data) return null;
    const achievements = data.game?.availableGameStats?.achievements ?? [];
    return Object.fromEntries(achievements.map((a) => [a.name, a]));
  }).then((schema) => schema ?? {});
}

/**
 * Global achievement unlock percentages (rarity) for a game.
 * Returns a map: apiName → percentage (0–100).
 * Does not require an API key.
 */
export async function getGlobalAchievementPercentages(
  appId: number
): Promise<Record<string, number>> {
  return cached(`achievement-percent:${appId}`, 6 * HOUR, async () => {
    const data = await steamFetch<{
      achievementpercentages?: {
        achievements?: Array<{ name: string; percent: number }>;
      };
    }>(
      "ISteamUserStats/GetGlobalAchievementPercentagesForApp/v2/",
      { gameid: appId.toString() },
      false // no API key for this endpoint
    );
    if (!data) return null;
    const stats = data.achievementpercentages?.achievements ?? [];
    return Object.fromEntries(stats.map((s) => [s.name, Number(s.percent)]));
  }).then((percentages) => percentages ?? {});
}

// ─── Steam Store API ──────────────────────────────────────────────────────────

export interface AppCategory {
  id: number;
  description: string;
}

export interface AppGenre {
  id: string;
  description: string;
}

export interface AppDetails {
  name: string;
  steam_appid: number;
  type?: string;                     // "game" | "dlc" | "demo" | "mod" | "video" | etc.
  short_description?: string;
  developers?: string[];
  publishers?: string[];
  genres?: AppGenre[];
  categories?: AppCategory[];
  release_date?: { coming_soon: boolean; date: string };
  metacritic?: { score: number; url: string };
  recommendations?: { total: number };
  controller_support?: string;
  is_free: boolean;
  price_overview?: {
    currency: string;
    initial: number;
    final: number;
    discount_percent: number;
    initial_formatted: string;
    final_formatted: string;
  };
  header_image?: string;
  capsule_image?: string;
  background?: string;
  website?: string;
  platforms?: { windows: boolean; mac: boolean; linux: boolean };
  required_age?: number | string;
  supported_languages?: string;
  dlc?: number[];
  achievements?: { total: number };
  screenshots?: Array<{ id: number; path_thumbnail: string; path_full: string }>;
  movies?: Array<{
    id: number;
    name: string;
    thumbnail: string;
    highlight: boolean;
    webm?: { "480": string; max: string };
    mp4?: { "480": string; max: string };
    hls_h264?: string;
    dash_h264?: string;
  }>;
}

/** Request headers for the Store API (the User-Agent is added by fetchRetry). */
const STORE_FETCH_HEADERS = {
  "Accept": "application/json, text/plain, */*",
  "Accept-Language": "fr-FR,fr;q=0.9,en;q=0.8",
};

/** Store appdetails allows roughly 200 requests / 5 min; after a 429 we back off for 60 s. */
const storePacer = createPacer(600);
const STORE_COOLDOWN_MS = 60_000;
const STORE_MAX_BACKLOG_MS = 5_000;
const APP_DETAILS_TTL = 3 * DAY;
const MAX_LIVE_APP_DETAILS = 150;

/**
 * Raw Store API call for one app. Returns `{ details }` (null when the store has
 * no data for this app) or `{ rateLimited: true }` when Steam refused to answer.
 */
async function fetchAppDetailsOnce(
  appId: number,
  locale: StoreLocale
): Promise<{ details: AppDetails | null; rateLimited?: boolean; transient?: boolean }> {
  const url = `https://store.steampowered.com/api/appdetails?appids=${appId}&cc=${locale.country.toLowerCase()}&l=${locale.language}`;
  if (storePacer.backlog() > STORE_MAX_BACKLOG_MS) return { details: null, rateLimited: true };
  try {
    const res = await fetchRetry(url, {
      headers: STORE_FETCH_HEADERS,
      pacer: storePacer,
      retries: 0,
    });
    if (res.status === 429) {
      storePacer.penalize(STORE_COOLDOWN_MS);
      return { details: null, rateLimited: true };
    }
    if (!res.ok) return { details: null };
    const data = await readJson<Record<string, { success: boolean; data?: AppDetails }>>(res);
    // An unreadable body (HTML page) is a temporary failure, not "this app has no data"
    if (!data) return { details: null, transient: true };
    const entry = data[appId.toString()];
    return { details: entry?.success && entry.data ? entry.data : null };
  } catch {
    return { details: null, transient: true };
  }
}

/**
 * Full game metadata from the Steam Store API (no API key required, cached 12 h).
 * Falls back to the batch store endpoint when appdetails is rate-limited.
 * Returns null if the game is not found or the API is unavailable.
 */
export async function getAppDetails(appId: number, locale: StoreLocale = DEFAULT_STORE_LOCALE): Promise<AppDetails | null> {
  return (await getBulkAppDetails([appId], undefined, locale)).get(appId) ?? null;
}

// ─── Badges & XP ─────────────────────────────────────────────────────────────

export interface PlayerBadge {
  badgeid: number;
  level: number;
  completion_time: number;
  xp: number;
  scarcity: number;
  appid?: number;
  communityitemid?: string;
  border_color?: number;
}

export interface PlayerBadgesData {
  badges: PlayerBadge[];
  player_xp: number;
  player_level: number;
  player_xp_needed_to_level_up: number;
  player_xp_needed_current_level: number;
}

/** Player badges, total XP, and level progression. */
export async function getPlayerBadges(
  steamId: string
): Promise<PlayerBadgesData | null> {
  const data = await steamFetch<{ response?: PlayerBadgesData }>(
    "IPlayerService/GetBadges/v1/",
    { steamid: steamId }
  );
  return data?.response ?? null;
}

// ─── Badge asset info (Steam Economy API) ────────────────────────────────────

export interface BadgeAssetInfo {
  classid: string;
  name?: string;
  /** Hash — combine with getBadgeIconCdnUrl() to get full URL. */
  icon_url?: string;
  icon_url_large?: string;
  type?: string;
  tradable?: boolean;
  marketable?: boolean;
}

/**
 * Full URL of a Steam economy image (trading cards, badges, inventory items).
 * Uses the fastly host directly: the cloudflare hostnames answer with a 301 that Notion does not follow.
 */
export function getEconomyImageUrl(hash: string, size = "330x0"): string {
  return `https://community.fastly.steamstatic.com/economy/image/${hash}/${size}`;
}

/** Convert a Steam Economy icon_url hash to a full CDN URL (96×96). */
export function getBadgeIconCdnUrl(iconUrlHash: string): string {
  return getEconomyImageUrl(iconUrlHash, "96fx96f");
}

/**
 * Fetch Steam Economy asset class info for a list of badge communityitemids.
 * Uses appid=753 (Steam Community — trading cards, badges, emoticons, …).
 * Returns a map of classid → BadgeAssetInfo.
 */
export async function getBadgeAssetInfoBatch(
  communityItemIds: string[]
): Promise<Map<string, BadgeAssetInfo>> {
  const result = new Map<string, BadgeAssetInfo>();
  if (communityItemIds.length === 0) return result;

  const BATCH = 100;
  for (let i = 0; i < communityItemIds.length; i += BATCH) {
    const batch = communityItemIds.slice(i, i + BATCH);
    try {
      const url = new URL(`${STEAM_API_BASE}/ISteamEconomy/GetAssetClassInfo/v1/`);
      url.searchParams.set("key", key());
      url.searchParams.set("appid", "753");
      url.searchParams.set("language", "english");
      url.searchParams.set("class_count", batch.length.toString());
      batch.forEach((id, idx) => {
        url.searchParams.set(`classid${idx}`, id);
        url.searchParams.set(`instanceid${idx}`, "0");
      });

      const res = await fetch(url.toString(), { cache: "no-store" });
      if (res.ok) {
        const data = await readJson<{
          result?: Record<
            string,
            | {
                name?: string;
                icon_url?: string;
                icon_url_large?: string;
                type?: string;
                tradable?: string;
                marketable?: string;
              }
            | boolean
          >;
        }>(res);
        if (data?.result) {
          for (const [classid, info] of Object.entries(data.result)) {
            if (classid === "success" || typeof info === "boolean") continue;
            result.set(classid, {
              classid,
              name: info.name,
              icon_url: info.icon_url,
              icon_url_large: info.icon_url_large,
              type: info.type,
              tradable: info.tradable === "1",
              marketable: info.marketable === "1",
            });
          }
        }
      }
    } catch {
      // Non-critical
    }
    if (i + BATCH < communityItemIds.length) {
      await new Promise((r) => setTimeout(r, 600));
    }
  }
  return result;
}

// ─── Per-game user stats ──────────────────────────────────────────────────────

export interface GameStatEntry {
  name: string;
  value: number;
}

export interface GameStatsData {
  steamID: string;
  gameName: string;
  stats?: GameStatEntry[];
}

/**
 * Per-game user stats (kills, deaths, rounds, etc.).
 * Returns null if unavailable, private, or the game has no stats schema.
 */
export async function getUserStatsForGame(
  steamId: string,
  appId: number
): Promise<GameStatsData | null> {
  const data = await steamFetch<{ playerstats?: GameStatsData }>(
    "ISteamUserStats/GetUserStatsForGame/v2/",
    { steamid: steamId, appid: appId.toString() }
  );
  return data?.playerstats ?? null;
}

// ─── Wishlist ─────────────────────────────────────────────────────────────────

export interface WishlistItem {
  appid: number;
  priority: number;
  added: number; // unix timestamp
}

/** Player wishlist. Returns empty array if the wishlist is private or not found. */
export async function getWishlist(steamId: string): Promise<WishlistItem[]> {
  // Primary: authenticated Steam Web API (works regardless of privacy setting)
  try {
    const data = await steamFetch<{
      response?: {
        items?: Array<{ appid: number; priority: number; date_added: number }>;
      };
    }>("IWishlistService/GetWishlist/v1/", { steamid: steamId });
    if (data?.response?.items && data.response.items.length > 0) {
      return data.response.items.map((item) => ({
        appid: item.appid,
        priority: item.priority ?? 0,
        added: item.date_added ?? 0,
      }));
    }
  } catch {
    // Fall through to Store API
  }

  // Fallback: Store API (public wishlists only)
  const all: WishlistItem[] = [];
  try {
    let page = 0;
    while (true) {
      const url = `https://store.steampowered.com/wishlist/profiles/${steamId}/wishlistdata/?p=${page}`;
      const res = await fetchRetry(url, { retries: 1 });
      if (!res.ok) break;
      const raw = await readJson<Record<string, unknown>>(res);
      if (!raw || typeof raw !== "object") break;
      const entries = Object.entries(raw).filter(([k]) => /^\d+$/.test(k));
      if (entries.length === 0) break;
      for (const [appid, item] of entries) {
        const obj = item as { priority?: number; added?: number };
        all.push({
          appid: parseInt(appid, 10),
          priority: obj.priority ?? 0,
          added: obj.added ?? 0,
        });
      }
      if (entries.length < 100) break;
      page++;
      await new Promise((r) => setTimeout(r, 500));
    }
  } catch {
    // Wishlist may be private — not a hard failure
  }
  return all;
}

// ─── Friends ─────────────────────────────────────────────────────────────────

export interface SteamFriend {
  steamid: string;
  relationship: string;
  friend_since: number; // unix timestamp
}

/** Full friend list for a player. Returns empty array if the friends list is private. */
export async function getFriendList(steamId: string): Promise<SteamFriend[]> {
  const data = await steamFetch<{
    friendslist?: { friends?: SteamFriend[] };
  }>("ISteamUser/GetFriendList/v1/", {
    steamid: steamId,
    relationship: "friend",
  });
  return data?.friendslist?.friends ?? [];
}

// ─── Player groups ─────────────────────────────────────────────────────────────

/**
 * All Steam group IDs the user belongs to.
 * Returns empty array if private or unavailable.
 */
export async function getPlayerGroups(steamId: string): Promise<string[]> {
  const data = await steamFetch<{
    response?: { groups?: Array<{ gid: string }> };
  }>("ISteamUser/GetUserGroupList/v1/", { steamid: steamId });
  return (data?.response?.groups ?? []).map((g) => g.gid);
}

// ─── Current player count ─────────────────────────────────────────────────────

/**
 * Current concurrent player count for a specific game.
 * Does not require an API key.
 * Returns 0 if unavailable.
 */
export async function getCurrentPlayerCount(appId: number): Promise<number> {
  const data = await steamFetch<{
    response?: { player_count?: number; result?: number };
  }>("ISteamUserStats/GetNumberOfCurrentPlayers/v1/", { appid: appId.toString() }, false);
  return data?.response?.player_count ?? 0;
}

// ─── Workshop ─────────────────────────────────────────────────────────────────

export interface NewsItem {
  title: string;
  url: string;
  date: number; // unix timestamp
}

/** Latest news posts of a game (no API key required, cached 30 min). */
export async function getSteamNews(appId: number, count = 3): Promise<NewsItem[]> {
  return cached(`news:${appId}:${count}`, 30 * 60_000, async () => {
    const data = await steamFetch<{
      appnews?: { newsitems?: Array<{ title: string; url: string; date: number }> };
    }>("ISteamNews/GetNewsForApp/v2/", { appid: appId.toString(), count: count.toString(), maxlength: "200" }, false);
    if (!data) return null;
    return (data.appnews?.newsitems ?? []).map((n) => ({ title: n.title, url: n.url, date: n.date }));
  }).then((items) => items ?? []);
}

export interface WorkshopItem {
  publishedfileid: string;
  creator: string;
  creator_appid: number;
  consumer_appid: number;
  title: string;
  description?: string;
  preview_url?: string;
  time_created?: number;
  time_updated?: number;
  subscriptions?: number;
  favorited?: number;
  lifetime_subscriptions?: number;
  lifetime_favorited?: number;
  views?: number;
  tags?: Array<{ tag: string; display_name?: string }>;
}

/** Workshop items published by the user. Returns empty array if none or unavailable. */
export async function getWorkshopItems(
  steamId: string
): Promise<WorkshopItem[]> {
  const data = await steamFetch<{
    response?: {
      publishedfiledetails?: WorkshopItem[];
      total?: number;
    };
  }>("IPublishedFileService/GetUserFiles/v1/", {
    steamid: steamId,
    numperpage: "100",
    return_tags: "1",
    return_previews: "1",
    return_metadata: "1",
  });
  return data?.response?.publishedfiledetails ?? [];
}

// ─── Bulk Store API ───────────────────────────────────────────────────────────

/**
 * Fetch Store API metadata for many appIds. No API key required.
 *
 * 1. Fresh results come from the 12 h cache (re-syncs are near-instant).
 * 2. Missing apps are fetched from appdetails (full data) at Steam's pace.
 * 3. As soon as Steam rate-limits us — or an app has no appdetails entry — the
 *    remaining apps are filled from the batch store endpoint (100 per request),
 *    so every game still gets a name, header image, price and release date.
 *    Such partial entries are cached for 1 h only, so later syncs upgrade them.
 */
export async function getBulkAppDetails(
  appIds: number[],
  onProgress?: (msg: string) => void,
  locale: StoreLocale = DEFAULT_STORE_LOCALE
): Promise<Map<number, AppDetails>> {
  const result = new Map<number, AppDetails>();
  const unique = [...new Set(appIds)];
  if (unique.length === 0) return result;

  syncLog(`[StoreAPI] getBulkAppDetails: ${unique.length} jeux à récupérer (${localeKey(locale)})`);

  // Names, prices and descriptions depend on the language and country: they are part of the key
  const cacheKey = (id: number) => `app-details:${localeKey(locale)}:${id}`;
  const toFetch: number[] = [];
  const fallback: number[] = [];

  await Promise.all(
    unique.map(async (id) => {
      const hit = await peekCache<AppDetails | false>(cacheKey(id));
      if (hit) result.set(id, hit);
      else if (hit === false) fallback.push(id);
      else toFetch.push(id);
    })
  );
  if (result.size > 0) syncLog(`[StoreAPI] ${result.size} jeux servis par le cache`);

  let rateLimited = false;
  let done = 0;
  // Steam allows ~200 appdetails calls / 5 min: spend a bounded budget per sync and let the
  // batch endpoint cover the rest — later syncs upgrade those games to full data.
  const live = toFetch.slice(0, MAX_LIVE_APP_DETAILS);
  fallback.push(...toFetch.slice(MAX_LIVE_APP_DETAILS));
  await mapLimit(live, 3, async (id) => {
    if (rateLimited) {
      fallback.push(id);
      return;
    }
    const { details, rateLimited: limited, transient } = await fetchAppDetailsOnce(id, locale);
    if (limited) {
      rateLimited = true;
      syncLog(`[StoreAPI] HTTP 429 — bascule sur l'API batch pour les jeux restants`);
      fallback.push(id);
    } else if (details) {
      result.set(id, details);
      storeCache(cacheKey(id), APP_DETAILS_TTL, details);
    } else {
      if (!transient) storeCache(cacheKey(id), APP_DETAILS_TTL, false);
      fallback.push(id);
    }
    done++;
    if (done % 25 === 0) onProgress?.(`Métadonnées Store : ${done}/${live.length}…`);
  });

  if (fallback.length > 0) {
    const items = await getStoreItems(fallback, locale);
    for (const [id, item] of items) {
      if (!item.visible) continue;
      const partial = storeItemToAppDetails(item);
      result.set(id, partial);
      storeCache(cacheKey(id), HOUR, partial);
    }
    syncLog(`[StoreAPI] API batch : ${items.size}/${fallback.length} jeux récupérés`);
  }

  const missing = unique.filter((id) => !result.has(id));
  syncLog(`[StoreAPI] Terminé — OK=${result.size}/${unique.length}, ÉCHEC=${missing.length}`);
  if (missing.length > 0) syncLog(`[StoreAPI] Jeux sans données: ${missing.join(", ")}`);
  return result;
}

// ─── Trading cards ────────────────────────────────────────────────────────────

export interface TradingCard {
  classid: string;
  /** Short display name, e.g. "Joe Musashi". */
  name: string;
  /** Economy image hash — use with getEconomyImageUrl(hash) */
  icon_url: string;
  market_hash_name: string;
}

/**
 * Fetch all trading cards available for a game.
 *
 * Primary:  the user's public badge page for the game (needs a SteamID).
 * Fallback: ISteamEconomy/GetAssetPrices (official, key required) so we
 *           can still get class IDs and then resolve icons via GetAssetClassInfo.
 *
 * Returns an empty array if the game has no trading cards or all requests fail.
 */
export async function getTradingCardsForApp(appId: number, steamId?: string): Promise<TradingCard[]> {
  return (await cached<TradingCard[] | null>(`trading-cards:${appId}:${steamId ? "page" : "api"}`, 24 * HOUR, async () => {
    const cards = await fetchTradingCards(appId, steamId);
    return cards.length > 0 ? cards : null;
  })) ?? [];
}

async function fetchTradingCards(appId: number, steamId?: string): Promise<TradingCard[]> {
  // ── Primary: the game's public badge page ────────────────────────────────
  if (steamId) {
    const cards = await scrapeGameCards(steamId, appId, false);
    if (cards && cards.length > 0) return cards;
  }

  // ── Secondary: IGameServersService economy item lookup ────────────────────
  // GetAssetClassInfo requires knowing class IDs up front.  We derive them
  // through GetAssetPrices (appid 753) which lists all tradable items, then
  // filter by game tag and item class 2.
  try {
    const priceUrl = new URL(`${STEAM_API_BASE}/ISteamEconomy/GetAssetPrices/v1/`);
    priceUrl.searchParams.set("key", key());
    priceUrl.searchParams.set("appid", "753");
    priceUrl.searchParams.set("currency", "1");
    priceUrl.searchParams.set("language", "english");

    const res = await fetch(priceUrl.toString(), { cache: "no-store" });
    if (!res.ok) return [];

    const data = await readJson<{
      result?: {
        success?: boolean;
        assets?: Array<{
          classid: string;
          name?: string;
          tags?: Record<string, string>;
        }>;
      };
    }>(res);

    if (!data?.result?.success || !data.result.assets) return [];

    // Keep only trading cards (item_class=2) for this game (appid tag)
    const tag_app = `tag_app_${appId}`;
    const tag_class = "2"; // Trading Card
    const classIds = data.result.assets
      .filter((a) => {
        if (!a.tags) return false;
        const isCard = Object.values(a.tags).includes(tag_class) ||
                       a.tags["item_class"] === tag_class;
        const isGame = Object.values(a.tags).includes(tag_app) ||
                       a.tags["Game"] === tag_app;
        return isCard && isGame;
      })
      .map((a) => a.classid);

    if (classIds.length === 0) return [];

    // Resolve icons via GetAssetClassInfo
    const infoMap = await getBadgeAssetInfoBatch(classIds);
    const cards: TradingCard[] = [];
    for (const [classid, info] of infoMap) {
      if (info.icon_url) {
        cards.push({
          classid,
          name: info.name ?? classid,
          icon_url: info.icon_url,
          market_hash_name: info.name ?? classid,
        });
      }
    }
    return cards;
  } catch {
    return [];
  }
}

// ─── Community items (Trading Cards, Backgrounds, Emoticons, Boosters, etc.) ─

/** Community item types we can list for a game. */
export type CommunityItemClass =
  | "card"              // trading card
  | "foil_card"         // foil trading card
  | "background"        // community_item_class 3
  | "emoticon"          // community_item_class 4
  | "booster"           // community_item_class 5
  | "profile_modifier"  // community_item_class 8
  | "chat_sticker"      // community_item_class 11
  | "mini_background"   // community_item_class 13
  | "avatar_frame"      // community_item_class 14
  | "animated_avatar";  // community_item_class 15

export interface CommunityItem {
  /** Stable identifier: Points Shop definition id, or "card:<appid>:<name>" for trading cards. */
  classid: string;
  name: string;
  /** Image identifier (economy hash for cards, file name for Points Shop items). */
  icon_url: string;
  /** Ready-to-use image URL — always prefer this over rebuilding one from `icon_url`. */
  image_url: string;
  market_hash_name: string;
  type: CommunityItemClass;
  /** Market search / listing or Points Shop URL */
  market_url: string;
}

/** Points Shop `community_item_class` → item type (cards are scraped separately). */
const REWARD_CLASS_TYPE: Record<number, CommunityItemClass> = {
  3: "background",
  4: "emoticon",
  5: "booster",
  8: "profile_modifier",
  11: "chat_sticker",
  13: "mini_background",
  14: "avatar_frame",
  15: "animated_avatar",
};

/** Display label (French) for each community item type. */
export const COMMUNITY_ITEM_TYPE_LABEL: Record<CommunityItemClass, string> = {
  card:             "Carte à échanger",
  foil_card:        "Carte Foil",
  background:       "Fond de profil",
  emoticon:         "Émoticône",
  booster:          "Pack Booster",
  profile_modifier: "Modificateur de profil",
  avatar_frame:     "Cadre d'avatar",
  chat_sticker:     "Sticker de chat",
  mini_background:  "Mini fond de profil",
  animated_avatar:  "Avatar animé",
};

/** Community pages answer HTTP 429 quickly — all callers share one pacer and back off together. */
const communityPacer = createPacer(500);

const COMMUNITY_HEADERS = {
  "Accept": "text/html,application/json;q=0.9,*/*;q=0.8",
  "Accept-Language": "en-US,en;q=0.9",
};

/**
 * Trading cards of a game, read from its public "gamecards" badge page
 * (the Market search endpoint they used to come from no longer exists).
 * Returns null when the page could not be loaded.
 */
async function scrapeGameCards(steamId: string, appId: number, foil: boolean): Promise<TradingCard[] | null> {
  const url =
    `https://steamcommunity.com/profiles/${steamId}/gamecards/${appId}?l=english` +
    (foil ? "&border=1" : "");
  try {
    const res = await fetchRetry(url, {
      headers: COMMUNITY_HEADERS,
      pacer: communityPacer,
      retries: 3,
      retryDelayMs: 3_000,
      onRateLimit: () => syncLog(`[Community] HTTP 429 appId=${appId} cartes — nouvel essai après pause`),
    });
    if (!res.ok) {
      syncLog(`[Community] HTTP ${res.status} appId=${appId} cartes${foil ? " foil" : ""}`);
      return null;
    }
    const html = await res.text();
    const cards: TradingCard[] = [];
    // Each card is a "badge_card_set_card" block holding its image and its title
    for (const block of html.split('class="badge_card_set_card').slice(1)) {
      const hash = block.match(/economy\/image\/([^"/?]+)/)?.[1];
      const titleHtml = block.match(/badge_card_set_title[^>]*>([\s\S]*?)<div class="badge_card_set_text ellipsis"/)?.[1];
      const name = titleHtml
        ?.replace(/<div class="badge_card_set_text_qty">[\s\S]*?<\/div>/g, "")
        .replace(/<[^>]*>/g, "")
        .replace(/\s+/g, " ")
        .trim();
      if (!hash || !name) continue;
      const hashName = `${appId}-${name}${foil ? " (Foil)" : ""}`;
      cards.push({
        classid: `${foil ? "foil_card" : "card"}:${appId}:${name}`,
        name,
        icon_url: hash,
        market_hash_name: hashName,
      });
    }
    return cards;
  } catch (err) {
    syncLog(`[Community] Exception appId=${appId} cartes: ${String(err)}`);
    return null;
  }
}

interface RewardDefinition {
  defid: number;
  community_item_class: number;
  active?: boolean;
  community_item_data?: {
    item_name?: string;
    item_title?: string;
    item_image_small?: string;
    item_image_large?: string;
  };
}

/** Backgrounds, emoticons, frames, stickers… of a game, from the Points Shop catalogue. */
async function fetchRewardItems(appId: number): Promise<CommunityItem[] | null> {
  return cached<CommunityItem[] | null>(`reward-items:${appId}`, 24 * HOUR, async () => {
    const data = await steamFetch<{ response?: { definitions?: RewardDefinition[] } }>(
      "ILoyaltyRewardsService/QueryRewardItems/v1/",
      { input_json: JSON.stringify({ appids: [appId], count: 1000, language: "english" }) }
    );
    if (!data) return null; // request failed — do not cache

    const items: CommunityItem[] = [];
    for (const def of data.response?.definitions ?? []) {
      const type = REWARD_CLASS_TYPE[def.community_item_class];
      const file = def.community_item_data?.item_image_large ?? def.community_item_data?.item_image_small;
      const name = def.community_item_data?.item_title ?? def.community_item_data?.item_name;
      if (!type || !file || !name || def.active === false) continue;
      items.push({
        classid: String(def.defid),
        name,
        icon_url: file,
        image_url: `https://cdn.fastly.steamstatic.com/steamcommunity/public/images/items/${appId}/${file}`,
        market_hash_name: name,
        type,
        market_url: `https://store.steampowered.com/points/shop/app/${appId}`,
      });
    }
    return items;
  });
}

function cardsToItems(cards: TradingCard[], foil: boolean): CommunityItem[] {
  return cards.map((c) => ({
    classid: c.classid,
    name: c.name,
    icon_url: c.icon_url,
    image_url: getEconomyImageUrl(c.icon_url),
    market_hash_name: c.market_hash_name,
    type: foil ? "foil_card" : "card",
    market_url: `https://steamcommunity.com/market/listings/753/${encodeURIComponent(c.market_hash_name)}`,
  }));
}

/**
 * Fetch ALL community items for a single game: Points Shop items (one request)
 * plus trading cards (normal + foil) for games that have them.
 * `steamId` is needed for the cards (they come from the public badge page).
 */
export async function getCommunityItemsForGame(
  appId: number,
  steamId?: string
): Promise<CommunityItem[]> {
  const results: CommunityItem[] = [...((await fetchRewardItems(appId)) ?? [])];

  const store = await getStoreItem(appId).catch(() => null);
  if (steamId && store?.hasTradingCards) {
    for (const foil of [false, true]) {
      const cards = await cached<TradingCard[] | null>(
        `game-cards:${appId}:${foil ? "foil" : "normal"}`,
        24 * HOUR,
        () => scrapeGameCards(steamId, appId, foil)
      );
      if (cards) results.push(...cardsToItems(cards, foil));
    }
  }
  return results;
}

/**
 * Fetch community items for multiple games, 3 games at a time.
 * Returns a Map of appId → CommunityItem[] (games without items are omitted).
 */
export async function getBulkCommunityItems(
  appIds: number[],
  onProgress?: (msg: string) => void,
  steamId?: string
): Promise<Map<number, CommunityItem[]>> {
  const result = new Map<number, CommunityItem[]>();
  if (appIds.length === 0) return result;

  // One batched request warms the store cache (needed to know which games have trading cards)
  await getStoreItems(appIds).catch(() => undefined);

  let done = 0;
  await mapLimit(appIds, 3, async (id) => {
    const items = await getCommunityItemsForGame(id, steamId);
    if (items.length > 0) {
      result.set(id, items);
      syncLog(`[Community] appId=${id} — ${items.length} objets (${[...new Set(items.map(i => i.type))].join(", ")})`);
    } else {
      syncLog(`[Community] appId=${id} — 0 objets (pas de contenu communautaire ou API inaccessible)`);
    }
    done++;
    if (done % 5 === 0 || done === appIds.length) {
      onProgress?.(`Objets de communauté : ${done}/${appIds.length} jeux traités…`);
    }
  });
  return result;
}

// ─── Game badges, market prices, Points Shop ──────────────────────────────────

export interface GameBadge {
  /** Empty when the user has no badge for this game yet. */
  title: string;
  level: number;
  xp: number;
  unlocked?: string;
  icon?: string;
}

/** Current badge (normal or foil) of a user for a game, read from its public badge page. */
export async function getGameBadge(steamId: string, appId: number, foil: boolean): Promise<GameBadge | null> {
  return cached<GameBadge | null>(`game-badge:${steamId}:${appId}:${foil}`, 10 * MINUTE, async () => {
    try {
      const res = await fetchRetry(
        `https://steamcommunity.com/profiles/${steamId}/gamecards/${appId}?l=english${foil ? "&border=1" : ""}`,
        { headers: COMMUNITY_HEADERS, pacer: communityPacer, retries: 2, retryDelayMs: 3_000 }
      );
      if (!res.ok) return null;
      const html = await res.text();
      const title = html.match(/badge_info_title">([^<]+)</)?.[1]?.trim() ?? "";
      const levelMatch = html.match(/Level (\d+), (\d+) XP/);
      return {
        title,
        level: levelMatch ? Number(levelMatch[1]) : 0,
        xp: levelMatch ? Number(levelMatch[2]) : 0,
        unlocked: html.match(/badge_info_unlocked">\s*([^<]+?)\s*</)?.[1],
        icon: html.match(/<img src="([^"]+)" class="badge_icon"/)?.[1],
      };
    } catch {
      return null;
    }
  }, { persist: false }); // per-user data stays in memory only
}

/** Market prices answer HTTP 429 after ~20 requests a minute — keep a slow shared pace. */
const marketPricePacer = createPacer(2_500);

/**
 * Lowest Market price of items (the "cote"), e.g. "0,30€". Items whose price cannot be
 * fetched within `budgetMs` (rate limit) are left out; fetched prices are cached for 6 hours.
 */
export async function getMarketPrices(hashNames: string[], budgetMs = 20_000): Promise<Map<string, string>> {
  const prices = new Map<string, string>();
  await Promise.all(
    hashNames.map(async (hashName) => {
      const price = await cached<string | null>(`market-price:${hashName}`, 6 * HOUR, async () => {
        if (marketPricePacer.backlog() > budgetMs) return null;
        try {
          const res = await fetchRetry(
            `https://steamcommunity.com/market/priceoverview/?appid=753&currency=3&market_hash_name=${encodeURIComponent(hashName)}`,
            { headers: COMMUNITY_HEADERS, pacer: marketPricePacer, retries: 0 }
          );
          if (res.status === 429) {
            marketPricePacer.penalize(30_000);
            return null;
          }
          if (!res.ok) return null;
          const data = await readJson<{ success?: boolean; lowest_price?: string; median_price?: string }>(res);
          return data?.success ? (data.lowest_price ?? data.median_price ?? null) : null;
        } catch {
          return null;
        }
      });
      if (price) prices.set(hashName, price);
    })
  );
  return prices;
}

export interface PointShopItem {
  defid: number;
  name: string;
  /** French label of the item kind (profile background, emoticon, avatar frame…). */
  type: string;
  cost: number;
  image: string;
  animated: boolean;
}

const POINT_SHOP_CLASS_LABEL: Record<number, string> = {
  3: "Fond de profil",
  4: "Émoticône",
  5: "Pack Booster",
  8: "Modificateur de profil",
  11: "Sticker de chat",
  12: "Effet de chat",
  13: "Mini fond de profil",
  14: "Cadre d'avatar",
  15: "Avatar animé",
  16: "Skin de clavier (Deck)",
  17: "Vidéo de démarrage (Deck)",
};

/** Everything a game sells in the Steam Points Shop (backgrounds, emoticons, frames, stickers…). */
export async function getPointShopItems(appId: number): Promise<PointShopItem[]> {
  const items = await cached<PointShopItem[] | null>(`point-shop:${appId}`, 24 * HOUR, async () => {
    const data = await steamFetch<{ response?: { definitions?: Array<RewardDefinition & { point_cost?: string; community_item_data?: { animated?: boolean } }> } }>(
      "ILoyaltyRewardsService/QueryRewardItems/v1/",
      { input_json: JSON.stringify({ appids: [appId], count: 1000, language: "english" }) }
    );
    if (!data) return null;
    const result: PointShopItem[] = [];
    for (const def of data.response?.definitions ?? []) {
      const file = def.community_item_data?.item_image_large ?? def.community_item_data?.item_image_small;
      const name = def.community_item_data?.item_title ?? def.community_item_data?.item_name;
      const type = POINT_SHOP_CLASS_LABEL[def.community_item_class];
      if (!type || !file || !name || def.active === false) continue;
      result.push({
        defid: def.defid,
        name,
        type,
        cost: Number(def.point_cost ?? 0),
        image: `https://cdn.fastly.steamstatic.com/steamcommunity/public/images/items/${appId}/${file}`,
        animated: def.community_item_data?.animated === true,
      });
    }
    return result;
  });
  return items ?? [];
}

// ─── Additional image URL helpers ─────────────────────────────────────────────

/** Workshop item URL on Steam Community. */
export function getWorkshopItemUrl(publishedfileid: string): string {
  return `https://steamcommunity.com/sharedfiles/filedetails/?id=${publishedfileid}`;
}

/** Portrait capsule used in Steam Library grid view (600×900). */
export function getGamePortraitImageUrl(appId: number): string {
  return `https://cdn.cloudflare.steamstatic.com/steam/apps/${appId}/library_600x900_2x.jpg`;
}

// ─── Inventory ────────────────────────────────────────────────────────────────

export interface InventoryTag {
  category: string;
  internal_name: string;
  localized_category_name: string;
  localized_tag_name: string;
  color?: string;
}

export interface InventoryItem {
  assetid: string;
  classid: string;
  name: string;
  market_name: string;
  type: string;
  /** Full CDN URL for the item icon (96×96). */
  icon_url: string;
  tradable: boolean;
  marketable: boolean;
  commodity: boolean;
  tags?: InventoryTag[];
  /** Which game this item comes from (e.g. "CS2", "Community", "TF2"). */
  source?: string;
}

/**
 * Fetch one Steam inventory page (all pages via pagination).
 * Returns empty array if private, unavailable, or on error.
 */
async function fetchSteamInventory(
  steamId: string,
  appId: number,
  contextId: number,
  source: string
): Promise<InventoryItem[]> {
  const items: InventoryItem[] = [];
  let lastAssetId: string | undefined;
  try {
    while (true) {
      const params = new URLSearchParams({ l: "english", count: "5000" });
      if (lastAssetId) params.set("start_assetid", lastAssetId);
      const url = `https://steamcommunity.com/inventory/${steamId}/${appId}/${contextId}?${params.toString()}`;
      const res = await fetchRetry(url, {
        headers: { Accept: "application/json, text/plain, */*" },
        retries: 1,
      });
      if (!res.ok) {
        console.warn(`[inventory] ${source} (${appId}/${contextId}): HTTP ${res.status}`);
        break;
      }
      const data = await readJson<{
        success?: number | boolean;
        assets?: Array<{ assetid: string; classid: string; instanceid: string }>;
        descriptions?: Array<{
          classid: string;
          instanceid: string;
          name: string;
          market_name: string;
          type: string;
          icon_url: string;
          tradable: number;
          marketable: number;
          commodity: number;
          tags?: InventoryTag[];
        }>;
        more_items?: number;
        last_assetid?: string;
      }>(res);
      if (!data || data.success === false || data.success === 0) break;
      if (!data.assets?.length || !data.descriptions?.length) break;
      const descMap = new Map(
        data.descriptions.map((d) => [`${d.classid}_${d.instanceid}`, d])
      );
      for (const asset of data.assets) {
        const desc = descMap.get(`${asset.classid}_${asset.instanceid}`);
        if (!desc) continue;
        items.push({
          assetid: asset.assetid,
          classid: asset.classid,
          name: desc.name,
          market_name: desc.market_name,
          type: desc.type,
          icon_url: getEconomyImageUrl(desc.icon_url, "96fx96f"),
          tradable: desc.tradable === 1,
          marketable: desc.marketable === 1,
          commodity: desc.commodity === 1,
          tags: desc.tags,
          source,
        });
      }
      if (!data.more_items || !data.last_assetid) break;
      lastAssetId = data.last_assetid;
      await new Promise((r) => setTimeout(r, 1000));
    }
  } catch (err) {
    console.warn(`[inventory] ${source} (${appId}/${contextId}) error:`, err);
  }
  console.log(`[inventory] ${source} (${appId}/${contextId}): ${items.length} items`);
  return items;
}

/**
 * Fetch Steam inventory for all major games in parallel.
 * Covers CS2 (730/2), Steam Community (753/6), TF2 (440/2), Dota 2 (570/2), Rust (252490/2).
 * Returns empty array if all inventories are private or unavailable.
 */
export async function getInventoryItems(steamId: string): Promise<InventoryItem[]> {
  const sources = [
    { appId: 730,    contextId: 2, source: "CS2" },
    { appId: 753,    contextId: 6, source: "Community" },
    { appId: 440,    contextId: 2, source: "TF2" },
    { appId: 570,    contextId: 2, source: "Dota 2" },
    { appId: 252490, contextId: 2, source: "Rust" },
  ];
  const results = await Promise.allSettled(
    sources.map(({ appId, contextId, source }) =>
      fetchSteamInventory(steamId, appId, contextId, source)
    )
  );
  return results.flatMap((r) => (r.status === "fulfilled" ? r.value : []));
}

// ─── DLC details via IStoreBrowseService ─────────────────────────────────────

export interface DlcDetail {
  appId: number;
  name: string;
  isFree: boolean;
  headerImage?: string;
  /** Every image asset the store lists for the DLC (header, capsules...). */
  images: StoreImage[];
  /** Full-size screenshots of the DLC. */
  screenshots: string[];
  releaseTimestamp?: number;  // Unix timestamp
  priceFinalCents?: number;
  priceInitialCents?: number;
  discountPct?: number;
  priceFormatted?: string;       // e.g. "6,99€"
  priceInitialFormatted?: string;
}

/**
 * Fetch DLC metadata through the batch store endpoint (IStoreBrowseService/GetItems,
 * no API key required, 100 DLC per request).
 * Takes the DLC ids of each base game (`AppDetails.dlc`) and returns Map<gameAppId, DlcDetail[]>.
 * (The former GetDLCForApps endpoint answers with an HTML page and no longer works.)
 */
export async function getDlcForApps(
  dlcIdsByGame: Map<number, number[]>,
  locale: StoreLocale = DEFAULT_STORE_LOCALE
): Promise<Map<number, DlcDetail[]>> {
  const result = new Map<number, DlcDetail[]>();
  const allDlcIds = [...new Set([...dlcIdsByGame.values()].flat())];
  if (allDlcIds.length === 0) return result;

  const items = await getStoreItems(allDlcIds, locale);
  syncLog(`[DLC] ${items.size}/${allDlcIds.length} DLC résolus via l'API batch`);

  for (const [gameId, dlcIds] of dlcIdsByGame) {
    const dlcs: DlcDetail[] = [];
    for (const id of dlcIds) {
      const item = items.get(id);
      if (!item) continue;
      dlcs.push({
        appId: id,
        name: item.name,
        isFree: item.isFree,
        headerImage: item.assets.header,
        images: item.images,
        screenshots: item.screenshots,
        releaseTimestamp: item.releaseTimestamp,
        priceFinalCents: item.priceFinalCents,
        priceInitialCents: item.priceInitialCents,
        discountPct: item.discountPct,
        priceFormatted: item.priceFormatted,
        priceInitialFormatted: item.priceInitialFormatted,
      });
    }
    if (dlcs.length > 0) result.set(gameId, dlcs);
  }
  return result;
}

// ─── Steam group details ──────────────────────────────────────────────────────

export interface GroupDetail {
  groupId: string;
  name: string;
  url: string;
  avatar?: string;
  memberCount?: number;
  headline?: string;
}

function xmlTag(xml: string, tag: string): string | undefined {
  const match = xml.match(new RegExp(`<${tag}>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</${tag}>`));
  return match?.[1]?.trim() || undefined;
}

/**
 * Name, avatar and member count of Steam groups, read from the public group XML.
 * Groups that cannot be resolved are returned with a generic name.
 */
export async function getGroupDetails(groupIds: string[]): Promise<Map<string, GroupDetail>> {
  const result = new Map<string, GroupDetail>();
  const unique = [...new Set(groupIds)];

  await mapLimit(unique, 4, async (gid) => {
    const detail = await cached<GroupDetail | null>(`group:${gid}`, DAY, async () => {
      try {
        const res = await fetchRetry(
          `https://steamcommunity.com/gid/${gid}/memberslistxml/?xml=1`,
          { retries: 1 }
        );
        if (!res.ok) return null;
        const xml = await res.text();
        const name = xmlTag(xml, "groupName");
        if (!name) return null;
        const count = Number(xmlTag(xml, "memberCount"));
        return {
          groupId: gid,
          name,
          url: `https://steamcommunity.com/gid/${gid}`,
          avatar: xmlTag(xml, "avatarFull"),
          memberCount: Number.isFinite(count) ? count : undefined,
          headline: xmlTag(xml, "headline"),
        };
      } catch {
        return null;
      }
    });
    result.set(
      gid,
      detail ?? { groupId: gid, name: `Groupe ${gid}`, url: `https://steamcommunity.com/gid/${gid}` }
    );
  });
  return result;
}
