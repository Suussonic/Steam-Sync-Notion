import type { SectionKey } from "@/lib/config/sync-config";

/**
 * The sections of the synchronisation, in display order (shared by the summary and the settings dialog).
 * Their title and description are the `section.<key>.title` and `section.<key>.description` messages.
 */
export const SYNC_SECTIONS: readonly SectionKey[] = [
  "library",
  "achievements",
  "profile",
  "wishlist",
  "friends",
  "badges",
  "inventory",
  "workshop",
  "groups",
  "stats",
  "communityItems",
  "commands",
];
