import { type NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { resolveSyncConfig, sanitizeSyncConfig, storeLocaleOf } from "@/lib/config/sync-config";
import { refreshScheduledSync } from "@/lib/notion/schedule/store";
import { updateWorkspaceLocale } from "@/lib/notion/webhook/workspaces";
import { getT } from "@/lib/i18n/server";

// ─── GET /api/config — returns the current user's sync config ─────────────────

export async function GET() {
  const session = await getSession();

  if (!session.isLoggedIn) {
    return NextResponse.json({ error: (await getT()).t("api.unauthenticated") }, { status: 401 });
  }

  return NextResponse.json(resolveSyncConfig(session.notionSyncConfig));
}

// ─── POST /api/config — saves the user's sync config ─────────────────────────

export async function POST(request: NextRequest) {
  const session = await getSession();

  if (!session.isLoggedIn) {
    return NextResponse.json({ error: (await getT()).t("api.unauthenticated") }, { status: 401 });
  }

  let config: unknown;
  try {
    config = await request.json();
  } catch {
    return NextResponse.json({ error: "Corps JSON invalide" }, { status: 400 });
  }

  if (typeof config !== "object" || config === null) {
    return NextResponse.json({ error: "Configuration invalide" }, { status: 400 });
  }

  session.notionSyncConfig = sanitizeSyncConfig(config);
  await session.save();
  await refreshScheduledConfig(session);

  return NextResponse.json({ ok: true });
}

// ─── DELETE /api/config — resets the user's sync config to defaults ───────────

export async function DELETE() {
  const session = await getSession();

  if (!session.isLoggedIn) {
    return NextResponse.json({ error: (await getT()).t("api.unauthenticated") }, { status: 401 });
  }

  session.notionSyncConfig = undefined;
  await session.save();
  await refreshScheduledConfig(session);

  return NextResponse.json({ ok: true });
}

/** The scheduled synchronisation and the automatic commands (when the user opted in) use the settings saved here. */
async function refreshScheduledConfig(session: Awaited<ReturnType<typeof getSession>>): Promise<void> {
  if (!session.notionWorkspaceId) return;
  const config = resolveSyncConfig(session.notionSyncConfig);
  await refreshScheduledSync(session.notionWorkspaceId, { config }).catch(() => undefined);
  await updateWorkspaceLocale(session.notionWorkspaceId, storeLocaleOf(config)).catch(() => undefined);
}
