/**
 * Notion OAuth 2.0 helpers (public integration).
 *
 * Flow:
 * 1. buildNotionAuthUrl()   redirects the user to Notion with an anti-CSRF state
 * 2. Notion redirects to /api/auth/notion/callback?code=...&state=...
 * 3. exchangeNotionCode()   trades the code for an access token
 * 4. revokeNotionToken()    invalidates the token when the user disconnects
 */

import { NOTION_VERSION } from "@/lib/notion/client";
import { USER_AGENT } from "@/lib/config/app";

const NOTION_AUTH_URL = "https://api.notion.com/v1/oauth/authorize";
const NOTION_TOKEN_URL = "https://api.notion.com/v1/oauth/token";
const NOTION_REVOKE_URL = "https://api.notion.com/v1/oauth/revoke";

/** Builds the Notion authorization URL with an anti-CSRF state. */
export function buildNotionAuthUrl(state: string): string {
  const params = new URLSearchParams({
    client_id: process.env.NOTION_CLIENT_ID!,
    response_type: "code",
    owner: "user",
    redirect_uri: process.env.NOTION_REDIRECT_URI!,
    state,
  });
  return `${NOTION_AUTH_URL}?${params.toString()}`;
}

export interface NotionTokenResponse {
  access_token: string;
  workspace_id: string;
  workspace_name: string;
  workspace_icon: string | null;
  bot_id: string;
  owner: {
    type: string;
    user?: {
      id: string;
      name: string;
      avatar_url: string | null;
    };
  };
}

function oauthHeaders(): Record<string, string> {
  const credentials = Buffer.from(
    `${process.env.NOTION_CLIENT_ID}:${process.env.NOTION_CLIENT_SECRET}`
  ).toString("base64");
  return {
    "Content-Type": "application/json",
    "Notion-Version": NOTION_VERSION,
    "User-Agent": USER_AGENT,
    Authorization: `Basic ${credentials}`,
  };
}

/** Trades the authorization code for a Notion access token. Returns null when the exchange fails. */
export async function exchangeNotionCode(code: string): Promise<NotionTokenResponse | null> {
  try {
    const res = await fetch(NOTION_TOKEN_URL, {
      method: "POST",
      headers: oauthHeaders(),
      body: JSON.stringify({
        grant_type: "authorization_code",
        code,
        redirect_uri: process.env.NOTION_REDIRECT_URI,
      }),
      signal: AbortSignal.timeout(15_000),
    });
    return res.ok ? ((await res.json()) as NotionTokenResponse) : null;
  } catch {
    return null;
  }
}

/** Revokes an access token on Notion's side. Returns whether Notion accepted the revocation. */
export async function revokeNotionToken(token: string): Promise<boolean> {
  try {
    const res = await fetch(NOTION_REVOKE_URL, {
      method: "POST",
      headers: oauthHeaders(),
      body: JSON.stringify({ token }),
      signal: AbortSignal.timeout(15_000),
    });
    return res.ok;
  } catch {
    return false;
  }
}
