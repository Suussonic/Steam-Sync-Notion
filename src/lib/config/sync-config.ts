// ─── Notion Sync Configuration ───────────────────────────────────────────────
// Per-user configuration for which sections to sync and how.

import { DEFAULT_STORE_LOCALE, STORE_COUNTRIES, STORE_LANGUAGES, type StoreLocale } from "@/lib/config/store-locale";

export type CoverImageType = "header" | "capsule" | "hero" | "icon";
export type AchievementsMode = "recent" | "all";

export interface LibraryConfig {
  enabled: boolean;
  /** Which image to use as page cover in the library database. */
  coverImageType: CoverImageType;
  /** Create the inline DLC table on each game page (the DLC list and its details are always synced). */
  includeDLC: boolean;
  /** Include community items (trading cards, backgrounds, emoticons…) on each game page. */
  includeCommunityItems: boolean;
  /** Also create a per-game inline database with one row per community item (hundreds of Notion requests per game — slow). */
  communityInlineDatabase: boolean;
}

export interface AchievementsConfig {
  enabled: boolean;
  /**
   * "recent" = top 50 recently-played games (fast, default).
   * "all"    = all owned games with community stats (slow, thorough).
   */
  mode: AchievementsMode;
  /**
   * Add an inline table of every achievement (name, description, icon, rarity, unlock date)
   * to each game page of the library. Default: true.
   */
  inGamePages: boolean;
}

export interface ProfileConfig {
  enabled: boolean;
}

export interface WishlistConfig {
  enabled: boolean;
  /** Create the "Sorties à venir" and "Sorties dans les 30 jours" views (release reminders). */
  releaseViews: boolean;
}

export interface FriendsConfig {
  enabled: boolean;
}

export interface BadgesConfig {
  enabled: boolean;
}

export interface InventoryConfig {
  enabled: boolean;
}

export interface WorkshopConfig {
  enabled: boolean;
}

export interface GroupsConfig {
  enabled: boolean;
}

export interface StatsConfig {
  enabled: boolean;
}

export interface CommunityItemsConfig {
  enabled: boolean;
  /**
   * Maximum number of games to fetch community items for.
   * Prioritises games with most playtime. Default: 100.
   */
  maxGames: number;
}

export interface CommandsConfig {
  /** Create the "Commandes Steam" database and run its pending commands on every sync. */
  enabled: boolean;
}

/** Language, region and tags of the Steam Store data written to Notion (not a section: no switch). */
export interface StoreConfig {
  /** Steam language name (see STORE_LANGUAGES). */
  language: string;
  /** Country code: sets the currency of the prices (see STORE_COUNTRIES). */
  country: string;
  /** Number of Steam tags written per game; 0 turns the tags column off. */
  maxTags: number;
}

export interface NotionSyncConfig {
  library: LibraryConfig;
  achievements: AchievementsConfig;
  profile: ProfileConfig;
  wishlist: WishlistConfig;
  friends: FriendsConfig;
  badges: BadgesConfig;
  inventory: InventoryConfig;
  workshop: WorkshopConfig;
  groups: GroupsConfig;
  stats: StatsConfig;
  communityItems: CommunityItemsConfig;
  commands: CommandsConfig;
  store: StoreConfig;
}

/** The parts of the configuration that are synchronised sections with an on/off switch. */
export type SectionKey = Exclude<keyof NotionSyncConfig, "store">;

export const DEFAULT_NOTION_SYNC_CONFIG: NotionSyncConfig = {
  library:        { enabled: true,  coverImageType: "header", includeDLC: true, includeCommunityItems: true, communityInlineDatabase: false },
  achievements:   { enabled: true,  mode: "recent", inGamePages: true },
  profile:        { enabled: true },
  wishlist:       { enabled: true, releaseViews: true },
  friends:        { enabled: true },
  badges:         { enabled: true },
  inventory:      { enabled: false },
  workshop:       { enabled: true },
  groups:         { enabled: true },
  stats:          { enabled: true },
  communityItems: { enabled: true, maxGames: 100 },
  commands:       { enabled: true },
  store:          { language: DEFAULT_STORE_LOCALE.language, country: DEFAULT_STORE_LOCALE.country, maxTags: 10 },
};

/** Language and country of the Steam data, as a user's settings choose them. */
export function storeLocaleOf(config: NotionSyncConfig): StoreLocale {
  return { language: config.store.language, country: config.store.country };
}

/** Fills every missing section and option of a (possibly partial or older) stored configuration. */
export function resolveSyncConfig(config?: Partial<NotionSyncConfig> | null): NotionSyncConfig {
  const resolved = { ...DEFAULT_NOTION_SYNC_CONFIG };
  for (const key of Object.keys(DEFAULT_NOTION_SYNC_CONFIG) as Array<keyof NotionSyncConfig>) {
    Object.assign(resolved, { [key]: { ...DEFAULT_NOTION_SYNC_CONFIG[key], ...(config?.[key] ?? {}) } });
  }
  return resolved;
}

const CHOICES: Record<string, readonly string[]> = {
  coverImageType: ["header", "capsule", "hero", "icon"],
  mode: ["recent", "all"],
  language: STORE_LANGUAGES.map((l) => l.value),
  country: STORE_COUNTRIES.map((c) => c.value),
};
const NUMBER_RANGES: Record<string, { min: number; max: number }> = {
  maxGames: { min: 1, max: 500 },
  maxTags: { min: 0, max: 20 },
};

/**
 * Builds a configuration from untrusted input: only known sections and options are kept, with
 * the expected type, and anything else falls back to the default.
 */
export function sanitizeSyncConfig(input: unknown): NotionSyncConfig {
  const raw = typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {};
  const result = resolveSyncConfig();

  for (const section of Object.keys(DEFAULT_NOTION_SYNC_CONFIG) as Array<keyof NotionSyncConfig>) {
    const given = raw[section];
    if (typeof given !== "object" || given === null) continue;
    const target = result[section] as unknown as Record<string, unknown>;

    for (const option of Object.keys(target)) {
      const value = (given as Record<string, unknown>)[option];
      if (typeof value !== typeof target[option]) continue;
      if (typeof value === "string" && !CHOICES[option]?.includes(value)) continue;
      if (typeof value === "number") {
        const range = NUMBER_RANGES[option];
        if (!Number.isFinite(value) || !range) continue;
        target[option] = Math.min(Math.max(Math.round(value), range.min), range.max);
        continue;
      }
      target[option] = value;
    }
  }
  return result;
}
