/**
 * Notion webhook handling: runs a "Commandes Steam" row as soon as the user
 * creates or edits it — no sync button needed.
 */

import { createHmac, timingSafeEqual } from "crypto";
import { Client } from "@notionhq/client";
import type { PageObjectResponse } from "@notionhq/client/build/src/api-endpoints";
import { executeCommandPage, isCommandDue } from "@/lib/notion/commands/database";
import { expandInlineCommands } from "@/lib/notion/commands/inline";
import { getWorkspaceLink } from "@/lib/notion/webhook/workspaces";
import { createNotionClient, notionRetry } from "@/lib/notion/client";
import { sleep } from "@/lib/infra/http";

export interface NotionWebhookEvent {
  type: string;
  workspace_id?: string;
  entity?: { id: string; type: string };
}

/** Row events of the "Commandes Steam" database. */
const ROW_EVENTS = new Set(["page.created", "page.properties_updated"]);
/** Edits of a page body: look for `/steam …` lines. */
const CONTENT_EVENTS = new Set(["page.created", "page.content_updated"]);

/** Wait until the row has been untouched this long, so half-typed commands are not executed. */
const QUIET_PERIOD_MS = 8_000;
const MAX_WAIT_MS = 25_000;

/** Pages being processed right now — Notion may deliver the same event twice. */
const inFlight = new Set<string>();

/** Checks the `X-Notion-Signature` header (HMAC-SHA256 of the raw body, keyed with the verification token). */
export function verifySignature(rawBody: string, signature: string | null, verificationToken: string): boolean {
  if (!signature) return false;
  const expected = `sha256=${createHmac("sha256", verificationToken).update(rawBody).digest("hex")}`;
  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  return a.length === b.length && timingSafeEqual(a, b);
}

function isInCommandsDb(page: PageObjectResponse, commandsDbId: string): boolean {
  const parent = page.parent as { type: string; data_source_id?: string; database_id?: string };
  return parent.data_source_id === commandsDbId || parent.database_id === commandsDbId;
}

/** Reads the page, waiting for the user to stop typing (bounded). */
async function retrieveQuietPage(notion: Client, pageId: string): Promise<PageObjectResponse | null> {
  const startedAt = Date.now();
  for (;;) {
    const page = (await notionRetry(() => notion.pages.retrieve({ page_id: pageId }))) as PageObjectResponse;
    if (page.in_trash) return null;

    const quietFor = Date.now() - new Date(page.last_edited_time).getTime();
    if (quietFor >= QUIET_PERIOD_MS || Date.now() - startedAt > MAX_WAIT_MS) return page;
    await sleep(Math.min(QUIET_PERIOD_MS - quietFor + 500, MAX_WAIT_MS));
  }
}

export async function handleWebhookEvent(event: NotionWebhookEvent): Promise<void> {
  const isRow = ROW_EVENTS.has(event.type);
  const isContent = CONTENT_EVENTS.has(event.type);
  if ((!isRow && !isContent) || event.entity?.type !== "page" || !event.workspace_id) return;

  const pageId = event.entity.id;
  if (inFlight.has(pageId)) return;

  const link = await getWorkspaceLink(event.workspace_id);
  if (!link) return; // automatic commands not enabled for this workspace

  inFlight.add(pageId);
  try {
    const notion = createNotionClient(link.notionToken);
    const ctx = { steamId: link.steamId, locale: link.locale };

    // 1. A row of the "Commandes Steam" database
    if (isRow && link.commandsDbId) {
      const page = await retrieveQuietPage(notion, pageId);
      if (page && isInCommandsDb(page, link.commandsDbId)) {
        if (isCommandDue(page)) await executeCommandPage(notion, page, ctx);
        return;
      }
    }

    // 2. Any other page: `/steam …` lines written inside the document
    if (isContent) await expandInlineCommands(notion, pageId, ctx);
  } finally {
    inFlight.delete(pageId);
  }
}
