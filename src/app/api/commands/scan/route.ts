import { NextResponse } from "next/server";
import { createNotionClient } from "@/lib/notion/client";
import { getSession } from "@/lib/auth/session";
import { expandRecentPages } from "@/lib/notion/commands/inline";
import { resolveSyncConfig, storeLocaleOf } from "@/lib/config/sync-config";
import { getT } from "@/lib/i18n/server";

// ─── POST /api/commands/scan — replaces `/steam …` lines in recently edited Notion pages ──
// Works without any webhook or public URL: the dashboard calls it on demand or while it is open.

export async function POST() {
  const session = await getSession();
  const { t } = await getT();

  if (!session.isLoggedIn || !session.steamId || !session.notionToken) {
    return NextResponse.json({ error: t("api.unauthenticatedConnect") }, { status: 401 });
  }

  try {
    const notion = createNotionClient(session.notionToken);
    const { pages, replaced } = await expandRecentPages(notion, {
      steamId: session.steamId,
      locale: storeLocaleOf(resolveSyncConfig(session.notionSyncConfig)),
    });
    return NextResponse.json({ ok: true, pages, replaced });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : t("common.unknownError") },
      { status: 500 }
    );
  }
}
