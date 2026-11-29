import { type NextRequest, NextResponse } from "next/server";
import { getSteamProfile, steamReturnTo, verifySteamCallback } from "@/lib/auth/steam-openid";
import { getSession } from "@/lib/auth/session";
import { APP_URL } from "@/lib/config/app";

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const session = await getSession();

  // The state must be the one issued when this browser started the login (single use)
  const state = session.steamOpenIdState;
  session.steamOpenIdState = undefined;
  const steamId =
    state && searchParams.get("state") === state
      ? await verifySteamCallback(searchParams, steamReturnTo(APP_URL, state))
      : null;

  if (!steamId) {
    await session.save();
    return NextResponse.redirect(new URL("/?error=auth_failed", request.url));
  }

  const profile = await getSteamProfile(steamId);
  session.isLoggedIn = true;
  session.steamId = steamId;
  session.profile = profile ?? undefined;
  await session.save();

  return NextResponse.redirect(new URL("/dashboard", request.url));
}
