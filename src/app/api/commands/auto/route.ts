import { type NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { deleteWorkspaceLink, getWorkspaceLink, saveWorkspaceLink } from "@/lib/notion/webhook/workspaces";
import { resolveSyncConfig, storeLocaleOf } from "@/lib/config/sync-config";
import { getT } from "@/lib/i18n/server";

// ─── /api/commands/auto — opt in/out of automatic command execution (Notion webhooks) ──

const webhookConfigured = () => !!process.env.NOTION_WEBHOOK_VERIFICATION_TOKEN;

export async function GET() {
  const session = await getSession();
  if (!session.isLoggedIn || !session.notionWorkspaceId) {
    return NextResponse.json({ error: (await getT()).t("api.unauthenticated") }, { status: 401 });
  }
  const link = await getWorkspaceLink(session.notionWorkspaceId);
  return NextResponse.json({ enabled: !!link, webhookConfigured: webhookConfigured() });
}

export async function POST(request: NextRequest) {
  const session = await getSession();
  if (!session.isLoggedIn || !session.steamId || !session.notionToken || !session.notionWorkspaceId) {
    return NextResponse.json({ error: (await getT()).t("api.unauthenticatedConnect") }, { status: 401 });
  }

  const { enabled } = (await request.json().catch(() => ({}))) as { enabled?: boolean };

  if (!enabled) {
    await deleteWorkspaceLink(session.notionWorkspaceId);
    return NextResponse.json({ enabled: false, webhookConfigured: webhookConfigured() });
  }
  await saveWorkspaceLink({
    workspaceId: session.notionWorkspaceId,
    notionToken: session.notionToken,
    steamId: session.steamId,
    commandsDbId: session.notionCommandsDbId ?? "",
    locale: storeLocaleOf(resolveSyncConfig(session.notionSyncConfig)),
  });
  return NextResponse.json({ enabled: true, webhookConfigured: webhookConfigured() });
}
