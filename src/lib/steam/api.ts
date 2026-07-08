/**
 * Steam Web API client.
 * Covers all major player data endpoints.
 */

import { syncLog } from "@/lib/logger";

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

  const res = await fetch(url.toString(), { cache: "no-store" });
  if (!res.ok) return null;
  return res.json() as Promise<T>;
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
  const data = await steamFetch<{
    game?: {
      availableGameStats?: { achievements?: GameAchievementSchema[] };
    };
  }>("ISteamUserStats/GetSchemaForGame/v2/", {
    appid: appId.toString(),
    l: "english",
  });
  const achievements =
    data?.game?.availableGameStats?.achievements ?? [];
  return Object.fromEntries(achievements.map((a) => [a.name, a]));
}

/**
 * Global achievement unlock percentages (rarity) for a game.
 * Returns a map: apiName → percentage (0–100).
 * Does not require an API key.
 */
export async function getGlobalAchievementPercentages(
  appId: number
): Promise<Record<string, number>> {
  const data = await steamFetch<{
    achievementpercentages?: {
      achievements?: Array<{ name: string; percent: number }>;
    };
  }>(
    "ISteamUserStats/GetGlobalAchievementPercentagesForApp/v2/",
    { gameid: appId.toString() },
    false // no API key for this endpoint
  );
  const stats = data?.achievementpercentages?.achievements ?? [];
  return Object.fromEntries(stats.map((s) => [s.name, s.percent]));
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
  }>;
}

/** Browser-like headers to avoid HTTP 403/400 from Steam's Store API on server-side requests. */
const STORE_FETCH_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  "Accept": "application/json, text/plain, */*",
  "Accept-Language": "fr-FR,fr;q=0.9,en;q=0.8",
};

/**
 * Full game metadata from the Steam Store API (no API key required).
 * Returns null if the game is not found or the API is unavailable.
 */
export async function getAppDetails(appId: number): Promise<AppDetails | null> {
  const url = `https://store.steampowered.com/api/appdetails?appids=${appId}&cc=fr&l=french`;
  try {
    const res = await fetch(url, { cache: "no-store", headers: STORE_FETCH_HEADERS });
    if (!res.ok) return null;
    const data = (await res.json()) as Record<
      string,
      { success: boolean; data?: AppDetails }
    >;
    const entry = data[appId.toString()];
    if (!entry?.success || !entry.data) return null;
    return entry.data;
  } catch {
    return null;
  }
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

/** Convert a Steam Economy icon_url hash to a full CDN URL (96×96). */
export function getBadgeIconCdnUrl(iconUrlHash: string): string {
  return `https://community.cloudflare.steamstatic.com/economy/image/${iconUrlHash}/96fx96f`;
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
        const data = (await res.json()) as {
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
        };
        if (data.result) {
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
      const res = await fetch(url, {
        cache: "no-store",
        headers: { "User-Agent": "SteamTrackerNotion/1.0" },
      });
      if (!res.ok) break;
      const raw = (await res.json()) as Record<string, unknown>;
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
 * Fetch Store API metadata for many appIds concurrently (10 at a time).
 * No API key required. Returns a Map of appId → AppDetails.
 * Note: the multi-appid batch endpoint returns HTTP 400 — individual requests only.
 */
export async function getBulkAppDetails(
  appIds: number[]
): Promise<Map<number, AppDetails>> {
  const result = new Map<number, AppDetails>();
  if (appIds.length === 0) return result;

  syncLog(`[StoreAPI] getBulkAppDetails: ${appIds.length} jeux à récupérer`);

  // Sequential with 800ms between requests stays under Steam's ~1.5 req/s rate limit.
  // On 429: wait 60s then retry once; on second 429: skip and log.
  const DELAY_MS = 800;
  const RETRY_WAIT_MS = 60_000;

  let ok = 0, fail = 0;

  for (let i = 0; i < appIds.length; i++) {
    const appId = appIds[i];
    const url = `https://store.steampowered.com/api/appdetails?appids=${appId}&cc=fr&l=french`;

    let done = false;
    for (let attempt = 0; attempt <= 1 && !done; attempt++) {
      try {
        const res = await fetch(url, { cache: "no-store", headers: STORE_FETCH_HEADERS });
        if (res.ok) {
          const data = (await res.json()) as Record<
            string,
            { success: boolean; data?: AppDetails }
          >;
          const entry = data[appId.toString()];
          if (entry?.success && entry.data) {
            result.set(appId, entry.data);
            ok++;
          } else {
            fail++;
            syncLog(`[StoreAPI] ÉCHEC appId=${appId} — success=${entry?.success ?? "absent"}`);
          }
          done = true;
        } else if (res.status === 429 && attempt === 0) {
          syncLog(`[StoreAPI] HTTP 429 appId=${appId} — attente ${RETRY_WAIT_MS / 1000}s puis retry`);
          await new Promise((r) => setTimeout(r, RETRY_WAIT_MS));
          // loop continues for retry
        } else {
          fail++;
          syncLog(`[StoreAPI] HTTP ${res.status} appId=${appId}`);
          done = true;
        }
      } catch (err) {
        fail++;
        syncLog(`[StoreAPI] Exception appId=${appId}: ${String(err)}`);
        done = true;
      }
    }

    if (i < appIds.length - 1) {
      await new Promise((r) => setTimeout(r, DELAY_MS));
    }
  }

  syncLog(`[StoreAPI] Terminé — OK=${ok}/${appIds.length}, ÉCHEC=${fail}`);
  const missing = appIds.filter((id) => !result.has(id));
  if (missing.length > 0) {
    syncLog(`[StoreAPI] Jeux sans données: ${missing.join(", ")}`);
  }
  return result;
}

// ─── Trading cards ────────────────────────────────────────────────────────────

export interface TradingCard {
  classid: string;
  /** Short display name, e.g. "Joe Musashi". */
  name: string;
  /** Economy image hash — use with: https://cdn.cloudflare.steamstatic.com/economy/image/{hash} */
  icon_url: string;
  market_hash_name: string;
}

/**
 * Fetch all trading cards available for a game.
 *
 * Primary:  Steam Community Market search (item_class_2 = Trading Cards).
 * Fallback: IStoreService/GetItemDefinitions (official, key required) so we
 *           can still get class IDs and then resolve icons via GetAssetClassInfo.
 *
 * Returns an empty array if the game has no trading cards or all requests fail.
 */
export async function getTradingCardsForApp(appId: number): Promise<TradingCard[]> {
  // ── Primary: Community Market search ─────────────────────────────────────
  try {
    // Do not encode brackets — Steam's render endpoint requires the raw array syntax.
    const url =
      `https://steamcommunity.com/market/search/render/` +
      `?appid=753` +
      `&category_753_Game[]=tag_app_${appId}` +
      `&category_753_item_class[]=tag_item_class_2` +
      `&norender=1&count=100&l=english`;

    const res = await fetch(url, {
      cache: "no-store",
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; SteamSyncNotion/1.0)",
        Accept: "application/json",
      },
    });
    if (res.ok) {
      const data = (await res.json()) as {
        success: boolean;
        results?: Array<{
          name: string;
          hash_name?: string;
          asset_description?: {
            classid: string;
            icon_url: string;
            name?: string;
            market_name?: string;
            market_hash_name?: string;
          };
        }>;
      };
      if (data.success && data.results && data.results.length > 0) {
        const cards = data.results
          .filter((r) => r.asset_description?.classid && r.asset_description.icon_url)
          .map((r) => ({
            classid: r.asset_description!.classid,
            name:
              r.asset_description!.market_name ??
              r.asset_description!.name ??
              r.name,
            icon_url: r.asset_description!.icon_url,
            market_hash_name:
              r.asset_description!.market_hash_name ??
              r.hash_name ??
              r.name,
          }));
        if (cards.length > 0) return cards;
      }
    }
  } catch {
    // fall through to secondary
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

    const data = (await res.json()) as {
      result?: {
        success?: boolean;
        assets?: Array<{
          classid: string;
          name?: string;
          tags?: Record<string, string>;
        }>;
      };
    };

    if (!data.result?.success || !data.result.assets) return [];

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

/** All tradable community item types on the Steam Community Market. */
export type CommunityItemClass =
  | "card"              // item_class_2 normal
  | "foil_card"         // item_class_2 foil
  | "background"        // item_class_3
  | "emoticon"          // item_class_4
  | "booster"           // item_class_5
  | "profile_modifier"  // item_class_7
  | "avatar_frame"      // item_class_8
  | "chat_sticker"      // item_class_10
  | "mini_background"   // item_class_14
  | "animated_avatar";  // item_class_21

export interface CommunityItem {
  classid: string;
  name: string;
  /** Economy image hash — use with: https://community.cloudflare.steamstatic.com/economy/image/{hash}/330x0 */
  icon_url: string;
  market_hash_name: string;
  type: CommunityItemClass;
  /** Full market listing URL */
  market_url: string;
}

/** Map from CommunityItemClass to Steam item_class tag value. */
const COMMUNITY_ITEM_CLASS_TAG: Record<CommunityItemClass, string> = {
  card:             "tag_item_class_2",
  foil_card:        "tag_item_class_2",
  background:       "tag_item_class_3",
  emoticon:         "tag_item_class_4",
  booster:          "tag_item_class_5",
  profile_modifier: "tag_item_class_7",
  avatar_frame:     "tag_item_class_8",
  chat_sticker:     "tag_item_class_10",
  mini_background:  "tag_item_class_14",
  animated_avatar:  "tag_item_class_21",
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

/**
 * Fetch all community items of a given type for a game from the Steam
 * Community Market render endpoint (no API key required).
 * Returns an empty array if the game has no items of that type.
 */
async function fetchCommunityItemsByClass(
  appId: number,
  itemClass: CommunityItemClass
): Promise<CommunityItem[]> {
  const classTag = COMMUNITY_ITEM_CLASS_TAG[itemClass];
  // For foil cards add the cardborder_1 filter; for normal cards use cardborder_0
  const borderFilter =
    itemClass === "foil_card"
      ? `&category_753_cardborder[]=tag_cardborder_1`
      : itemClass === "card"
      ? `&category_753_cardborder[]=tag_cardborder_0`
      : "";

  const url =
    `https://steamcommunity.com/market/search/render/` +
    `?appid=753` +
    `&category_753_Game[]=tag_app_${appId}` +
    `&category_753_item_class[]=${classTag}` +
    borderFilter +
    `&norender=1&count=100&l=english`;

  try {
    const res = await fetch(url, {
      cache: "no-store",
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        "Accept": "application/json, text/plain, */*",
        "Accept-Language": "en-US,en;q=0.9",
        "Referer": "https://steamcommunity.com/market/",
      },
    });
    if (!res.ok) {
      syncLog(`[Market] HTTP ${res.status} appId=${appId} type=${itemClass}`);
      return [];
    }
    const data = (await res.json()) as {
      success: boolean;
      results?: Array<{
        name: string;
        hash_name?: string;
        asset_description?: {
          classid: string;
          icon_url: string;
          name?: string;
          market_name?: string;
          market_hash_name?: string;
        };
      }>;
    };
    if (!data.success || !data.results || data.results.length === 0) return [];

    return data.results
      .filter((r) => r.asset_description?.classid && r.asset_description.icon_url)
      .map((r) => {
        const hashName =
          r.asset_description!.market_hash_name ??
          r.hash_name ??
          r.name;
        return {
          classid: r.asset_description!.classid,
          name:
            r.asset_description!.market_name ??
            r.asset_description!.name ??
            r.name,
          icon_url: r.asset_description!.icon_url,
          market_hash_name: hashName,
          type: itemClass,
          market_url: `https://steamcommunity.com/market/listings/753/${encodeURIComponent(hashName)}`,
        };
      });
  } catch (err) {
    syncLog(`[Market] Exception appId=${appId} type=${itemClass}: ${String(err)}`);
    return [];
  }
}

/**
 * Fetch ALL community items for a single game.
 * Types are fetched in small parallel groups (3 at a time) to avoid
 * triggering Steam Market rate-limiting while still being reasonably fast.
 */
export async function getCommunityItemsForGame(
  appId: number
): Promise<CommunityItem[]> {
  const types: CommunityItemClass[] = [
    "card", "foil_card", "background", "emoticon", "booster",
    "profile_modifier", "avatar_frame", "chat_sticker", "mini_background", "animated_avatar",
  ];
  const results: CommunityItem[] = [];
  // Fetch in groups of 3 to stay under Steam's rate limit
  for (let i = 0; i < types.length; i += 3) {
    const group = types.slice(i, i + 3);
    const batch = await Promise.all(group.map((t) => fetchCommunityItemsByClass(appId, t)));
    results.push(...batch.flat());
    if (i + 3 < types.length) await new Promise((r) => setTimeout(r, 400));
  }
  return results;
}

/**
 * Fetch community items for multiple games in batches with rate-limiting.
 * Only fetches for games where the store details indicate Trading Cards (category 29).
 * Returns a Map of appId → CommunityItem[].
 */
export async function getBulkCommunityItems(
  appIds: number[],
  onProgress?: (msg: string) => void
): Promise<Map<number, CommunityItem[]>> {
  const result = new Map<number, CommunityItem[]>();
  if (appIds.length === 0) return result;

  const BATCH = 5;
  let done = 0;
  for (let i = 0; i < appIds.length; i += BATCH) {
    const batch = appIds.slice(i, i + BATCH);
    const results = await Promise.all(batch.map((id) => getCommunityItemsForGame(id)));
    batch.forEach((id, idx) => {
      const items = results[idx];
      if (items.length > 0) {
        result.set(id, items);
        syncLog(`[Market] appId=${id} — ${items.length} objets (${[...new Set(items.map(i => i.type))].join(", ")})`);
      } else {
        syncLog(`[Market] appId=${id} — 0 objets (pas de contenu communautaire ou API inaccessible)`);
      }
    });
    done += batch.length;
    onProgress?.(`Objets de communauté : ${done}/${appIds.length} jeux traités…`);
    if (i + BATCH < appIds.length) await new Promise((r) => setTimeout(r, 1500));
  }
  return result;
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
      const res = await fetch(url, {
        cache: "no-store",
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
          Accept: "application/json, text/plain, */*",
        },
      });
      if (!res.ok) {
        console.warn(`[inventory] ${source} (${appId}/${contextId}): HTTP ${res.status}`);
        break;
      }
      const data = (await res.json()) as {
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
      };
      if (data.success === false || data.success === 0) break;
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
          icon_url: `https://cdn.cloudflare.steamstatic.com/economy/image/${desc.icon_url}/96fx96f`,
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
  releaseTimestamp?: number;  // Unix timestamp
  priceFinalCents?: number;
  priceInitialCents?: number;
  discountPct?: number;
  priceFormatted?: string;       // e.g. "6,99€"
  priceInitialFormatted?: string;
}

/**
 * Fetch DLC metadata for a list of base-game appIds using
 * IStoreBrowseService/GetDLCForApps/v1 (no API key required).
 * Batches 50 games per request and returns a Map<gameAppId, DlcDetail[]>.
 */
export async function getDlcForApps(
  gameAppIds: number[]
): Promise<Map<number, DlcDetail[]>> {
  const result = new Map<number, DlcDetail[]>();
  if (gameAppIds.length === 0) return result;

  const BATCH = 50;
  const DELAY_MS = 600;

  for (let i = 0; i < gameAppIds.length; i += BATCH) {
    const batch = gameAppIds.slice(i, i + BATCH);

    try {
      // Build query: appids[0]=X&appids[1]=Y&...
      const params = batch
        .map((id, idx) => `appids[${idx}]=${id}`)
        .join("&");
      const url = `https://store.steampowered.com/IStoreBrowseService/GetDLCForApps/v1/?${params}&cc=fr&l=french`;

      const res = await fetch(url, {
        cache: "no-store",
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
          Accept: "application/json",
        },
      });
      if (!res.ok) {
        syncLog(`[DLC] HTTP ${res.status} batch[${i}..${i + batch.length - 1}]`);
      } else {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const raw = (await res.json()) as { response?: { apps?: any[] } };
        const apps = raw?.response?.apps ?? [];
        for (const app of apps) {
          const gameId: number = app.appid;
          const dlcs: DlcDetail[] = (app.dlcs ?? []).map(
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            (d: any): DlcDetail => {
              const price = d.prices?.[0];
              return {
                appId: d.appid as number,
                name: d.name ?? `DLC ${d.appid}`,
                isFree: d.is_free ?? false,
                headerImage: d.header_image ?? undefined,
                releaseTimestamp: d.release?.steam_release_date ?? undefined,
                priceFinalCents: price?.final ?? undefined,
                priceInitialCents: price?.initial ?? undefined,
                discountPct: price?.discount_pct ?? undefined,
                priceFormatted: price?.formatted_final ?? undefined,
                priceInitialFormatted: price?.formatted_initial ?? undefined,
              };
            }
          );
          if (dlcs.length > 0) result.set(gameId, dlcs);
        }
      }
    } catch (err) {
      syncLog(`[DLC] Exception batch[${i}..${i + batch.length - 1}]: ${String(err)}`);
    }

    if (i + BATCH < gameAppIds.length) {
      await new Promise((r) => setTimeout(r, DELAY_MS));
    }
  }

  return result;
}
