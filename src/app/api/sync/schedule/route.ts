import { type NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { isCronConfigured } from "@/lib/auth/cron";
import { resolveSyncConfig } from "@/lib/config/sync-config";
import { idsFromSession } from "@/lib/notion/schedule/sync-ids";
import { deleteScheduledSync, getScheduledSync, saveScheduledSync } from "@/lib/notion/schedule/store";
import { getT } from "@/lib/i18n/server";

// ─── /api/sync/schedule — opt in/out of the automatic daily synchronisation ──────────────────

function describe(entry: Awaited<ReturnType<typeof getScheduledSync>>) {
  return {
    enabled: !!entry,
    cronConfigured: isCronConfigured(),
    lastRunAt: entry?.lastRunAt ?? null,
    lastAttemptAt: entry?.lastAttemptAt ?? null,
    lastOutcome: entry?.lastOutcome ?? null,
    lastError: entry?.lastError ?? null,
  };
}

export async function GET() {
  const session = await getSession();
  if (!session.isLoggedIn || !session.notionWorkspaceId) {
    return NextResponse.json({ error: (await getT()).t("api.unauthenticated") }, { status: 401 });
  }
  return NextResponse.json(describe(await getScheduledSync(session.notionWorkspaceId)));
}

export async function POST(request: NextRequest) {
  const session = await getSession();
  const { t } = await getT();
  const { steamId, notionToken, notionWorkspaceId, profile } = session;
  if (!session.isLoggedIn || !steamId || !notionToken || !notionWorkspaceId || !profile) {
    return NextResponse.json({ error: t("api.unauthenticatedConnect") }, { status: 401 });
  }

  const { enabled } = (await request.json().catch(() => ({}))) as { enabled?: boolean };

  if (!enabled) {
    await deleteScheduledSync(notionWorkspaceId);
    return NextResponse.json(describe(null));
  }
  // Nothing is stored for a schedule that no scheduler would ever call
  if (!isCronConfigured()) {
    return NextResponse.json({ error: t("api.scheduleUnavailable") }, { status: 409 });
  }

  const existing = await getScheduledSync(notionWorkspaceId);
  const entry = {
    ...existing,
    workspaceId: notionWorkspaceId,
    notionToken,
    steamId,
    steamProfile: profile,
    config: resolveSyncConfig(session.notionSyncConfig),
    ids: { ...existing?.ids, ...idsFromSession(session) },
    enabledAt: existing?.enabledAt ?? new Date().toISOString(),
  };
  await saveScheduledSync(entry);
  return NextResponse.json(describe(entry));
}
