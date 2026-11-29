import { NextResponse } from "next/server";
import { createNotionClient } from "@/lib/notion/client";
import { getSession } from "@/lib/auth/session";
import { expandRecentPages } from "@/lib/notion/commands/inline";

export const maxDuration = 60;

// ─── POST /api/commands/scan — replaces `/steam …` lines in recently edited Notion pages ──
// Works without any webhook or public URL: the dashboard calls it on demand or while it is open.

export async function POST() {
  const session = await getSession();

  if (!session.isLoggedIn || !session.steamId || !session.notionToken) {
    return NextResponse.json({ error: "Non authentifié. Connecte-toi avec Steam et Notion d'abord." }, { status: 401 });
  }

  try {
    const notion = createNotionClient(session.notionToken);
    const { pages, replaced } = await expandRecentPages(notion, { steamId: session.steamId });
    return NextResponse.json({ ok: true, pages, replaced });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Erreur inconnue" },
      { status: 500 }
    );
  }
}
