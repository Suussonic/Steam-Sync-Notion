import { type NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { resolveSyncConfig, sanitizeSyncConfig } from "@/lib/config/sync-config";

// ─── GET /api/config — returns the current user's sync config ─────────────────

export async function GET() {
  const session = await getSession();

  if (!session.isLoggedIn) {
    return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  }

  return NextResponse.json(resolveSyncConfig(session.notionSyncConfig));
}

// ─── POST /api/config — saves the user's sync config ─────────────────────────

export async function POST(request: NextRequest) {
  const session = await getSession();

  if (!session.isLoggedIn) {
    return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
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

  return NextResponse.json({ ok: true });
}

// ─── DELETE /api/config — resets the user's sync config to defaults ───────────

export async function DELETE() {
  const session = await getSession();

  if (!session.isLoggedIn) {
    return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  }

  session.notionSyncConfig = undefined;
  await session.save();

  return NextResponse.json({ ok: true });
}
