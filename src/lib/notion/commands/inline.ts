/**
 * Inline Steam commands inside ANY Notion page.
 *
 * Write a line such as `/steam gamename:hades header` (or `!steam …`) in a document, anywhere
 * between your own text. When Notion's webhook reports the edit, the line is replaced by the
 * result: an image, a stats callout, a list of screenshots…
 */

import type { Client } from "@notionhq/client";
import type { BlockObjectRequest, BlockObjectResponse } from "@notionhq/client/build/src/api-endpoints";
import { runCommand, type CommandContext, type CommandResult } from "@/lib/steam/commands";
import { notionRetry } from "@/lib/notion/client";
import { buildItemBlocks, insertBlocks } from "@/lib/notion/commands/blocks";
import { sleep } from "@/lib/infra/http";
import { syncLog } from "@/lib/infra/logger";

/** `/steam <command>` or `!steam <command>` — the whole block must be the command. */
const TRIGGER = /^\s*[/!]steam\s+(.+?)\s*$/i;

/** Text blocks whose content can hold a command. */
const TRIGGER_BLOCKS = new Set(["paragraph", "quote", "bulleted_list_item", "numbered_list_item", "to_do"]);

/** Blocks we look inside (columns, toggles, callouts…). */
const MAX_DEPTH = 3;
const MAX_COMMANDS_PER_PAGE = 10;

/** A block edited more recently than this may still be mid-typing. */
const QUIET_PERIOD_MS = 10_000;
const MAX_WAIT_MS = 25_000;

interface Candidate {
  block: BlockObjectResponse;
  parentId: string;
  command: string;
}

function plain(block: BlockObjectResponse): string {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const content = (block as any)[block.type] as { rich_text?: Array<{ plain_text: string }> } | undefined;
  return (content?.rich_text ?? []).map((t) => t.plain_text).join("");
}

async function listChildren(notion: Client, blockId: string): Promise<BlockObjectResponse[]> {
  const blocks: BlockObjectResponse[] = [];
  let cursor: string | undefined;
  do {
    const res = await notionRetry(() =>
      notion.blocks.children.list({ block_id: blockId, page_size: 100, start_cursor: cursor })
    );
    for (const block of res.results) {
      if ("type" in block) blocks.push(block);
    }
    cursor = res.has_more ? (res.next_cursor ?? undefined) : undefined;
  } while (cursor);
  return blocks;
}

async function findCandidates(notion: Client, blockId: string, depth = 0): Promise<Candidate[]> {
  const found: Candidate[] = [];
  for (const block of await listChildren(notion, blockId)) {
    if (TRIGGER_BLOCKS.has(block.type)) {
      const match = plain(block).match(TRIGGER);
      if (match) {
        found.push({ block, parentId: blockId, command: match[1] });
        continue;
      }
    }
    if (block.has_children && depth < MAX_DEPTH && block.type !== "child_page" && block.type !== "child_database") {
      found.push(...(await findCandidates(notion, block.id, depth + 1)));
    }
  }
  return found;
}

/** Finds trigger lines, waiting (bounded) for lines that were typed a moment ago. */
async function findQuietCandidates(notion: Client, pageId: string): Promise<Candidate[]> {
  const startedAt = Date.now();
  for (;;) {
    const candidates = await findCandidates(notion, pageId);
    const age = (c: Candidate) => Date.now() - new Date(c.block.last_edited_time).getTime();
    const fresh = candidates.filter((c) => age(c) < QUIET_PERIOD_MS);
    if (fresh.length === 0 || Date.now() - startedAt > MAX_WAIT_MS) {
      return candidates.filter((c) => age(c) >= QUIET_PERIOD_MS);
    }
    await sleep(Math.min(QUIET_PERIOD_MS - Math.min(...fresh.map(age)) + 500, MAX_WAIT_MS));
  }
}

// ─── Result → Notion blocks ───────────────────────────────────────────────────

const image = (url: string, caption?: string): BlockObjectRequest => ({
  type: "image",
  image: {
    type: "external",
    external: { url },
    ...(caption ? { caption: [{ type: "text", text: { content: caption.slice(0, 200) } }] } : {}),
  },
});

function buildInlineBlocks(result: CommandResult, command: string): BlockObjectRequest[] {
  if (!result.ok) {
    return [{
      type: "quote",
      quote: {
        color: "red_background",
        rich_text: [{ type: "text", text: { content: `Commande « /steam ${command} » : ${result.error ?? "Erreur"}`.slice(0, 2000) } }],
      },
    }];
  }

  const blocks: BlockObjectRequest[] = [];
  const images = result.imageUrls?.length ? result.imageUrls : result.imageUrl ? [result.imageUrl] : [];
  const imageOnly = result.kind === "image";
  for (const url of images) blocks.push(image(url, imageOnly ? result.title : undefined));
  if (imageOnly) return blocks;

  const fields = (result.fields ?? []).slice(0, 25);
  const titleRun = {
    type: "text" as const,
    text: { content: result.title.slice(0, 200), ...(result.url ? { link: { url: result.url } } : {}) },
    annotations: { bold: true },
  };
  const body = result.text ? `\n${result.text.slice(0, 1800)}` : "";
  const children = fields.map((f) => ({
    type: "bulleted_list_item" as const,
    bulleted_list_item: {
      rich_text: [
        { type: "text" as const, text: { content: `${f.label} : ` }, annotations: { bold: true } },
        { type: "text" as const, text: { content: f.value.slice(0, 1900) } },
      ],
    },
  }));
  blocks.push({
    type: "quote",
    quote: {
      color: "gray_background",
      rich_text: [titleRun, ...(body ? [{ type: "text" as const, text: { content: body } }] : [])],
      // Plain bulleted items are valid quote children; the SDK's recursive type just cannot express it
      ...(children.length > 0 ? { children: children as never } : {}),
    },
  });
  blocks.push(...buildItemBlocks(result));
  return blocks;
}

/**
 * Expands `/steam …` lines in the pages edited recently (no webhook needed).
 * Used by the dashboard "scan" button and its watch mode.
 */
export async function expandRecentPages(
  notion: Client,
  ctx: CommandContext,
  sinceMs = 15 * 60_000
): Promise<{ pages: number; replaced: number }> {
  const res = await notionRetry(() =>
    notion.search({
      filter: { property: "object", value: "page" },
      sort: { direction: "descending", timestamp: "last_edited_time" },
      page_size: 15,
    })
  );
  const recent = res.results.filter(
    (p) => "last_edited_time" in p && Date.now() - new Date(p.last_edited_time).getTime() < sinceMs
  );

  let replaced = 0;
  for (const page of recent) replaced += await expandInlineCommands(notion, page.id, ctx);
  return { pages: recent.length, replaced };
}

/**
 * Replaces every `/steam …` line of the page by its result.
 * Returns how many lines were replaced.
 */
export async function expandInlineCommands(
  notion: Client,
  pageId: string,
  ctx: CommandContext
): Promise<number> {
  const candidates = (await findQuietCandidates(notion, pageId)).slice(0, MAX_COMMANDS_PER_PAGE);
  let replaced = 0;

  for (const { block, parentId, command } of candidates) {
    try {
      const result = await runCommand(command, ctx);
      const blocks = buildInlineBlocks(result, command);
      if (blocks.length === 0) continue;

      // Insert right after the command line, then remove the line — in that order so nothing is lost on failure
      await insertBlocks(notion, parentId, blocks, block.id);
      await notionRetry(() => notion.blocks.delete({ block_id: block.id }));
      replaced++;
      syncLog(`[Inline] "${command}" — ${result.ok ? "OK" : `ERREUR: ${result.error}`}`);
    } catch (err) {
      syncLog(`[Inline] "${command}" — EXCEPTION: ${String(err)}`);
    }
  }
  return replaced;
}
