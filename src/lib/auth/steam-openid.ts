/**
 * Steam OpenID 2.0 authentication helpers.
 *
 * Steam uses OpenID 2.0 (not OAuth), so the relying-party side is implemented here:
 * 1. Build the redirect URL (with an anti-CSRF `state` carried by `return_to`)
 * 2. Steam sends the user back with signed parameters
 * 3. Check the assertion locally (mode, endpoint, return_to, identity, signed fields),
 *    then have Steam verify the signature (`check_authentication`)
 * 4. Extract the SteamID64 from the claimed identifier
 */

import { getPlayerSummaries } from "@/lib/steam/api";

const OPENID_NS = "http://specs.openid.net/auth/2.0";
const STEAM_OPENID_URL = "https://steamcommunity.com/openid/login";
const STEAM_ID_REGEX = /^https:\/\/steamcommunity\.com\/openid\/id\/(\d{17})$/;
/** Fields that must be covered by Steam's signature for the assertion to be trusted. */
const REQUIRED_SIGNED_FIELDS = ["op_endpoint", "claimed_id", "identity", "return_to", "response_nonce", "assoc_handle"];

/** The callback URL Steam sends the user back to; `state` ties it to the browser that started the login. */
export function steamReturnTo(appUrl: string, state: string): string {
  return `${appUrl}/api/auth/steam/callback?state=${encodeURIComponent(state)}`;
}

/** Builds the URL to redirect the user to Steam for login. */
export function buildSteamLoginUrl(appUrl: string, state: string): string {
  const params = new URLSearchParams({
    "openid.ns": OPENID_NS,
    "openid.mode": "checkid_setup",
    "openid.return_to": steamReturnTo(appUrl, state),
    "openid.realm": appUrl,
    "openid.identity": `${OPENID_NS}/identifier_select`,
    "openid.claimed_id": `${OPENID_NS}/identifier_select`,
  });
  return `${STEAM_OPENID_URL}?${params.toString()}`;
}

/**
 * Verifies the OpenID callback from Steam.
 * Returns the 64-bit Steam ID if the assertion is valid and was meant for `expectedReturnTo`.
 */
export async function verifySteamCallback(
  searchParams: URLSearchParams,
  expectedReturnTo: string
): Promise<string | null> {
  const claimedId = searchParams.get("openid.claimed_id") ?? "";
  const steamId = claimedId.match(STEAM_ID_REGEX)?.[1];
  const signed = (searchParams.get("openid.signed") ?? "").split(",");

  const wellFormed =
    !!steamId &&
    searchParams.get("openid.ns") === OPENID_NS &&
    searchParams.get("openid.mode") === "id_res" &&
    searchParams.get("openid.op_endpoint") === STEAM_OPENID_URL &&
    searchParams.get("openid.return_to") === expectedReturnTo &&
    searchParams.get("openid.identity") === claimedId &&
    REQUIRED_SIGNED_FIELDS.every((field) => signed.includes(field));
  if (!wellFormed) return null;

  // Have Steam check its own signature: only the openid.* parameters are sent back
  const verifyParams = new URLSearchParams();
  for (const [key, value] of searchParams) {
    if (key.startsWith("openid.")) verifyParams.set(key, value);
  }
  verifyParams.set("openid.mode", "check_authentication");

  try {
    const response = await fetch(STEAM_OPENID_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: verifyParams.toString(),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) return null;
    return (await response.text()).includes("is_valid:true") ? (steamId ?? null) : null;
  } catch {
    return null;
  }
}

/** Public profile of a Steam account, reduced to what the application displays. */
export async function getSteamProfile(steamId: string): Promise<SteamProfile | null> {
  const [player] = await getPlayerSummaries([steamId]).catch(() => []);
  if (!player) return null;
  return {
    steamid: player.steamid,
    personaname: player.personaname,
    avatarfull: player.avatarfull,
    profileurl: player.profileurl,
    personastate: player.personastate,
  };
}

export interface SteamProfile {
  steamid: string;
  personaname: string;
  avatarfull: string;
  profileurl: string;
  personastate: number;
}
