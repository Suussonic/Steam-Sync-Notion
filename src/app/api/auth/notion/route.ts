import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { buildNotionAuthUrl } from "@/lib/auth/notion-oauth";
import { getSession } from "@/lib/auth/session";

export async function GET() {
  // Random anti-CSRF state, kept in the session and checked by the callback
  const state = randomBytes(16).toString("hex");
  const session = await getSession();
  session.notionOAuthState = state;
  await session.save();

  return NextResponse.redirect(buildNotionAuthUrl(state));
}
