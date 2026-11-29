import { type NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { deleteWorkspaceLink, getWorkspaceLink, saveWorkspaceLink } from "@/lib/notion/webhook/workspaces";

// ─── /api/commands/auto — opt in/out of automatic command execution (Notion webhooks) ──

const webhookConfigured = () => !!process.env.NOTION_WEBHOOK_VERIFICATION_TOKEN;

export async function GET() {
  const session = await getSession();
  if (!session.isLoggedIn || !session.notionWorkspaceId) {
    return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  }
  const link = await getWorkspaceLink(session.notionWorkspaceId);
  return NextResponse.json({ enabled: !!link, webhookConfigured: webhookConfigured() });
}

export async function POST(request: NextRequest) {
  const session = await getSession();
  if (!session.isLoggedIn || !session.steamId || !session.notionToken || !session.notionWorkspaceId) {
    return NextResponse.json({ error: "Non authentifié. Connecte-toi avec Steam et Notion d'abord." }, { status: 401 });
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
  });
  return NextResponse.json({ enabled: true, webhookConfigured: webhookConfigured() });
}
