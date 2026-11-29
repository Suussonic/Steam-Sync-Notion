import { randomBytes } from "node:crypto";
import { redirect } from "next/navigation";
import { buildSteamLoginUrl } from "@/lib/auth/steam-openid";
import { getSession } from "@/lib/auth/session";
import { APP_URL } from "@/lib/config/app";

/** Starts the Steam login: a random state, kept in the session, binds the callback to this browser. */
export async function GET() {
  const state = randomBytes(16).toString("hex");
  const session = await getSession();
  session.steamOpenIdState = state;
  await session.save();
  redirect(buildSteamLoginUrl(APP_URL, state));
}
