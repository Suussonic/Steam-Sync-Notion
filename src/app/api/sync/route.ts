import { type NextRequest, NextResponse } from "next/server";
import { getSession, type SessionData } from "@/lib/auth/session";
import { syncSteamToNotion } from "@/lib/notion/sync";
import { resolveSyncConfig } from "@/lib/config/sync-config";
import { getWorkspaceLink, saveWorkspaceLink } from "@/lib/notion/webhook/workspaces";

/**
 * Allow up to 5 minutes: syncing a large Steam library takes time.
 */
export const maxDuration = 300;

/** SteamIDs with a synchronisation in progress: a second run would only fight the first one. */
const runningSyncs = new Set<string>();

// ─── POST /api/sync — streams sync progress via Server-Sent Events ────────────

export async function POST() {
  const session = await getSession();

  if (!session.isLoggedIn || !session.steamId || !session.notionToken) {
    return NextResponse.json(
      { error: "Non authentifié. Connecte-toi avec Steam et Notion d'abord." },
      { status: 401 }
    );
  }
  const { steamId, notionToken } = session;
  if (runningSyncs.has(steamId)) {
    return NextResponse.json({ error: "Une synchronisation est déjà en cours." }, { status: 409 });
  }
  runningSyncs.add(steamId);

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (data: Record<string, unknown>) => {
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
        } catch {
          // Stream already closed
        }
      };

      try {
        const result = await syncSteamToNotion({
          notionToken,
          steamId,
          steamProfile: session.profile!,
          existingPageId: session.notionSyncPageId,
          existingLibraryDbId: session.notionLibraryDbId,
          existingAchievementsDbId: session.notionAchievementsDbId,
          existingProfilePageId: session.notionProfilePageId,
          existingWishlistDbId: session.notionWishlistDbId,
          existingFriendsDbId: session.notionFriendsDbId,
          existingBadgesDbId: session.notionBadgesDbId,
          existingInventoryDbId: session.notionInventoryDbId,
          existingWorkshopDbId: session.notionWorkshopDbId,
          existingGroupsDbId: session.notionGroupsDbId,
          existingStatsDbId: session.notionStatsDbId,
          existingCommunityItemsDbId: session.notionCommunityItemsDbId,
          existingCommandsDbId: session.notionCommandsDbId,
          config: resolveSyncConfig(session.notionSyncConfig),
          onProgress: (message) => send({ type: "progress", message }),
        });

        if (result.success) send({ type: "done", ...result, success: undefined });
        else send({ type: "error", message: result.error ?? "Erreur inconnue" });
      } catch (err) {
        send({ type: "error", message: err instanceof Error ? err.message : "Erreur inconnue" });
      } finally {
        runningSyncs.delete(steamId);
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no", // disable nginx buffering
    },
  });
}

// ─── PATCH /api/sync — persists page IDs into the session after sync ──────────
// The session cookie cannot be written once the event stream has started, so the
// browser sends the identifiers back when the run is over.

const NOTION_ID = /^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i;
const NOTION_URL = /^https:\/\/([\w-]+\.)?notion\.(so|site)\//;

const ID_FIELDS = {
  pageId: "notionSyncPageId",
  libraryDbId: "notionLibraryDbId",
  achievementsDbId: "notionAchievementsDbId",
  wishlistDbId: "notionWishlistDbId",
  friendsDbId: "notionFriendsDbId",
  badgesDbId: "notionBadgesDbId",
  inventoryDbId: "notionInventoryDbId",
  workshopDbId: "notionWorkshopDbId",
  groupsDbId: "notionGroupsDbId",
  statsDbId: "notionStatsDbId",
  communityItemsDbId: "notionCommunityItemsDbId",
  commandsDbId: "notionCommandsDbId",
  profilePageId: "notionProfilePageId",
} as const satisfies Record<string, keyof SessionData>;

export async function PATCH(request: NextRequest) {
  const session = await getSession();

  if (!session.isLoggedIn) {
    return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  }

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;

  for (const [field, sessionKey] of Object.entries(ID_FIELDS)) {
    const value = body[field];
    if (typeof value === "string" && NOTION_ID.test(value)) session[sessionKey] = value;
  }
  if (typeof body.pageUrl === "string" && NOTION_URL.test(body.pageUrl)) session.notionSyncPageUrl = body.pageUrl;

  session.lastSyncAt = new Date().toISOString();
  const { gamesCount, achievementsCount } = body;
  if (Number.isFinite(gamesCount) && Number.isFinite(achievementsCount)) {
    session.lastSyncStats = { games: Number(gamesCount), achievements: Number(achievementsCount) };
  }

  await session.save();

  // Keep the automatic-commands link (if enabled) in step with the latest database id / token
  if (session.notionWorkspaceId && session.notionToken && session.steamId) {
    const link = await getWorkspaceLink(session.notionWorkspaceId).catch(() => null);
    if (link) {
      await saveWorkspaceLink({
        workspaceId: session.notionWorkspaceId,
        notionToken: session.notionToken,
        steamId: session.steamId,
        commandsDbId: session.notionCommandsDbId ?? "",
      }).catch(() => undefined);
    }
  }

  return NextResponse.json({ ok: true });
}
