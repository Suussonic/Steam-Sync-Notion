import { type NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { revokeNotionToken } from "@/lib/auth/notion-oauth";
import { deleteWorkspaceLink } from "@/lib/notion/webhook/workspaces";

/** Disconnects Notion: revokes the token at Notion and deletes the server-side copy used by automatic commands. */
export async function POST(request: NextRequest) {
  const session = await getSession();
  const { notionToken, notionWorkspaceId } = session;
  if (notionToken) await revokeNotionToken(notionToken);
  if (notionWorkspaceId) await deleteWorkspaceLink(notionWorkspaceId).catch(() => undefined);
  session.notionToken = undefined;
  session.notionWorkspaceId = undefined;
  session.notionWorkspaceName = undefined;
  session.notionWorkspaceIcon = undefined;
  await session.save();
  return NextResponse.redirect(new URL("/dashboard", request.url), 303);
}
