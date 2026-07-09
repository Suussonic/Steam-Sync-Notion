// ─── Notion Sync Configuration ───────────────────────────────────────────────
// Per-user configuration for which sections to sync and how.

export type CoverImageType = "header" | "capsule" | "hero" | "icon";
export type AchievementsMode = "recent" | "all";

export interface LibraryConfig {
  enabled: boolean;
  /** Which image to use as page cover in the library database. */
  coverImageType: CoverImageType;
  /** Include sub-databases with DLC details for each game. */
  includeDLC: boolean;
  /** Include community items (trading cards, backgrounds, emoticons…) on each game page. */
  includeCommunityItems: boolean;
}

export interface AchievementsConfig {
  enabled: boolean;
  /**
   * "recent" = top 50 recently-played games (fast, default).
   * "all"    = all owned games with community stats (slow, thorough).
   */
  mode: AchievementsMode;
}

export interface ProfileConfig {
  enabled: boolean;
}

export interface WishlistConfig {
  enabled: boolean;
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
}

export const DEFAULT_NOTION_SYNC_CONFIG: NotionSyncConfig = {
  library:        { enabled: true,  coverImageType: "header", includeDLC: false, includeCommunityItems: true },
  achievements:   { enabled: true,  mode: "recent" },
  profile:        { enabled: true },
  wishlist:       { enabled: true },
  friends:        { enabled: true },
  badges:         { enabled: true },
  inventory:      { enabled: false },
  workshop:       { enabled: true },
  groups:         { enabled: true },
  stats:          { enabled: true },
  communityItems: { enabled: true, maxGames: 100 },
};
