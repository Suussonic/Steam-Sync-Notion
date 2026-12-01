/**
 * The identifiers a sync creates in Notion (main page, databases, profile page). Persisting them
 * lets the next run update everything in place instead of creating it again. Interactive syncs keep
 * them in the session cookie; scheduled runs keep them on the server.
 */

import type { SessionData } from "@/lib/auth/session";
import type { SyncOptions, SyncResult } from "@/lib/notion/sync";

/** One identifier: its key in a sync result, in the session, and in the sync options. */
export const SYNC_ID_FIELDS = [
  { result: "pageId", session: "notionSyncPageId", option: "existingPageId" },
  { result: "libraryDbId", session: "notionLibraryDbId", option: "existingLibraryDbId" },
  { result: "achievementsDbId", session: "notionAchievementsDbId", option: "existingAchievementsDbId" },
  { result: "wishlistDbId", session: "notionWishlistDbId", option: "existingWishlistDbId" },
  { result: "friendsDbId", session: "notionFriendsDbId", option: "existingFriendsDbId" },
  { result: "badgesDbId", session: "notionBadgesDbId", option: "existingBadgesDbId" },
  { result: "inventoryDbId", session: "notionInventoryDbId", option: "existingInventoryDbId" },
  { result: "workshopDbId", session: "notionWorkshopDbId", option: "existingWorkshopDbId" },
  { result: "groupsDbId", session: "notionGroupsDbId", option: "existingGroupsDbId" },
  { result: "statsDbId", session: "notionStatsDbId", option: "existingStatsDbId" },
  { result: "communityItemsDbId", session: "notionCommunityItemsDbId", option: "existingCommunityItemsDbId" },
  { result: "commandsDbId", session: "notionCommandsDbId", option: "existingCommandsDbId" },
  { result: "profilePageId", session: "notionProfilePageId", option: "existingProfilePageId" },
] as const satisfies ReadonlyArray<{
  result: keyof SyncResult;
  session: keyof SessionData;
  option: keyof SyncOptions;
}>;

/** Identifiers by their key in a sync result (`pageId`, `libraryDbId`...). */
export type SyncIds = Partial<Record<(typeof SYNC_ID_FIELDS)[number]["result"], string>>;

/** The identifiers a previous sync stored in the session. */
export function idsFromSession(session: Partial<SessionData>): SyncIds {
  const ids: SyncIds = {};
  for (const field of SYNC_ID_FIELDS) {
    const value = session[field.session];
    if (typeof value === "string" && value) ids[field.result] = value;
  }
  return ids;
}

/** The identifiers a finished sync reports; absent ones are not returned. */
export function idsFromResult(result: SyncResult): SyncIds {
  const ids: SyncIds = {};
  for (const field of SYNC_ID_FIELDS) {
    const value = result[field.result];
    if (typeof value === "string" && value) ids[field.result] = value;
  }
  return ids;
}

/** Sync options carrying previously created identifiers, so the run updates in place. */
export function optionsFromIds(ids: SyncIds): Partial<SyncOptions> {
  const options: Record<string, string> = {};
  for (const field of SYNC_ID_FIELDS) {
    const value = ids[field.result];
    if (value) options[field.option] = value;
  }
  return options;
}
