import { type NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { syncSteamToNotion } from "@/lib/notion/sync";
import { resolveSyncConfig } from "@/lib/config/sync-config";
import { SYNC_ID_FIELDS, idsFromSession, optionsFromIds } from "@/lib/notion/schedule/sync-ids";
import { refreshScheduledSync } from "@/lib/notion/schedule/store";
import { finishSync, tryStartSync } from "@/lib/notion/sync/running";
import { getWorkspaceLink, saveWorkspaceLink } from "@/lib/notion/webhook/workspaces";
import { getT } from "@/lib/i18n/server";

// ─── POST /api/sync — streams sync progress via Server-Sent Events ────────────

export async function POST() {
  const session = await getSession();
  const { t } = await getT();

  if (!session.isLoggedIn || !session.steamId || !session.notionToken) {
    return NextResponse.json({ error: t("api.unauthenticatedConnect") }, { status: 401 });
  }
  const { steamId, notionToken } = session;
  // A second run (interactive or scheduled) would only fight the first one
  if (!tryStartSync(steamId)) {
    return NextResponse.json({ error: t("api.syncRunning") }, { status: 409 });
  }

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
          ...optionsFromIds(idsFromSession(session)),
          config: resolveSyncConfig(session.notionSyncConfig),
          onProgress: (message) => send({ type: "progress", message }),
        });

        if (result.success) send({ type: "done", ...result, success: undefined });
        else send({ type: "error", message: result.error ?? t("common.unknownError") });
      } catch (err) {
        send({ type: "error", message: err instanceof Error ? err.message : t("common.unknownError") });
      } finally {
        finishSync(steamId);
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

export async function PATCH(request: NextRequest) {
  const session = await getSession();

  if (!session.isLoggedIn) {
    return NextResponse.json({ error: (await getT()).t("api.unauthenticated") }, { status: 401 });
  }

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;

  for (const field of SYNC_ID_FIELDS) {
    const value = body[field.result];
    if (typeof value === "string" && NOTION_ID.test(value)) session[field.session] = value;
  }
  if (typeof body.pageUrl === "string" && NOTION_URL.test(body.pageUrl)) session.notionSyncPageUrl = body.pageUrl;

  session.lastSyncAt = new Date().toISOString();
  const { gamesCount, achievementsCount } = body;
  if (Number.isFinite(gamesCount) && Number.isFinite(achievementsCount)) {
    session.lastSyncStats = { games: Number(gamesCount), achievements: Number(achievementsCount) };
  }

  await session.save();

  // Keep the opt-in server-side records (automatic commands, scheduled sync) in step with the latest ids / token
  if (session.notionWorkspaceId && session.notionToken && session.steamId) {
    const link = await getWorkspaceLink(session.notionWorkspaceId).catch(() => null);
    if (link) {
      await saveWorkspaceLink({
        workspaceId: session.notionWorkspaceId,
        notionToken: session.notionToken,
        steamId: session.steamId,
        commandsDbId: session.notionCommandsDbId ?? "",
        locale: link.locale,
      }).catch(() => undefined);
    }
    await refreshScheduledSync(session.notionWorkspaceId, {
      notionToken: session.notionToken,
      ids: idsFromSession(session),
    }).catch(() => undefined);
  }

  return NextResponse.json({ ok: true });
}
