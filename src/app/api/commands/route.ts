import { NextResponse } from "next/server";
import { createNotionClient } from "@/lib/notion/client";
import { getSession } from "@/lib/auth/session";
import { runNotionCommands } from "@/lib/notion/commands/database";
import { resolveSyncConfig, storeLocaleOf } from "@/lib/config/sync-config";
import { getT } from "@/lib/i18n/server";

// ─── POST /api/commands — runs the pending rows of the Notion "Commandes Steam" database ──

export async function POST() {
  const session = await getSession();
  const { t } = await getT();

  if (!session.isLoggedIn || !session.steamId || !session.notionToken) {
    return NextResponse.json({ error: t("api.unauthenticatedConnect") }, { status: 401 });
  }
  if (!session.notionCommandsDbId) {
    return NextResponse.json({ error: t("api.commandsDbMissing") }, { status: 409 });
  }

  try {
    const notion = createNotionClient(session.notionToken);
    const { executed, failed } = await runNotionCommands(notion, session.notionCommandsDbId, {
      steamId: session.steamId,
      locale: storeLocaleOf(resolveSyncConfig(session.notionSyncConfig)),
    });
    return NextResponse.json({ ok: true, executed, failed });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : t("common.unknownError") },
      { status: 500 }
    );
  }
}
