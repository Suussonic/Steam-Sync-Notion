import { NextResponse } from "next/server";
import { createNotionClient } from "@/lib/notion/client";
import { getSession } from "@/lib/auth/session";
import { runNotionCommands } from "@/lib/notion/commands/database";

export const maxDuration = 120;

// ─── POST /api/commands — runs the pending rows of the Notion "Commandes Steam" database ──

export async function POST() {
  const session = await getSession();

  if (!session.isLoggedIn || !session.steamId || !session.notionToken) {
    return NextResponse.json({ error: "Non authentifié. Connecte-toi avec Steam et Notion d'abord." }, { status: 401 });
  }
  if (!session.notionCommandsDbId) {
    return NextResponse.json(
      { error: "La base « Commandes Steam » n'existe pas encore. Lance d'abord une synchronisation." },
      { status: 409 }
    );
  }

  try {
    const notion = createNotionClient(session.notionToken);
    const { executed, failed } = await runNotionCommands(notion, session.notionCommandsDbId, {
      steamId: session.steamId,
    });
    return NextResponse.json({ ok: true, executed, failed });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Erreur inconnue" },
      { status: 500 }
    );
  }
}
