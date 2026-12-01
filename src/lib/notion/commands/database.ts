/**
 * Notion-side Steam commands.
 *
 * Notion has no API for custom slash commands, so commands live in a database:
 * write `gamename:cyberpunk header` in the "Commande" column, leave the status on
 * "À exécuter", then run a sync (or press "Exécuter les commandes" on the
 * dashboard). The row is filled with the result: image, text, link — and the
 * page body shows the full answer.
 */

import type { Client } from "@notionhq/client";
import type { BlockObjectRequest, PageObjectResponse } from "@notionhq/client/build/src/api-endpoints";
import { runCommand, type CommandContext, type CommandResult } from "@/lib/steam/commands";
import { batchProcess, fetchAllDatabasePages, notionRetry } from "@/lib/notion/client";
import { buildItemBlocks, insertBlocks } from "@/lib/notion/commands/blocks";
import { syncLog } from "@/lib/infra/logger";

export const COMMANDS_DB_TITLE = "Commandes Steam";

export const COMMAND_STATUS = {
  pending: "À exécuter",
  done: "Terminé",
  error: "Erreur",
} as const;

/** Rows created the first time the database exists, to show how it works. */
export const EXAMPLE_COMMANDS = [
  "help",
  "gamename:cyberpunk header",
  "gamename:hades icon",
  "gameid:730 info",
  "me profile",
];

const MAX_COMMANDS_PER_RUN = 50;

export function buildCommandsDbSchema() {
  return {
    Commande: { title: {} },
    Statut: {
      select: {
        options: [
          { name: COMMAND_STATUS.pending, color: "yellow" as const },
          { name: COMMAND_STATUS.done, color: "green" as const },
          { name: COMMAND_STATUS.error, color: "red" as const },
        ],
      },
    },
    Résultat: { rich_text: {} },
    "Commande exécutée": { rich_text: {} },
    Image: { files: {} },
    Lien: { url: {} },
    "Exécuté le": { date: {} },
  };
}

function plainText(page: PageObjectResponse, name: string): string {
  const prop = page.properties[name];
  if (prop?.type === "title") return prop.title.map((t) => t.plain_text).join("");
  if (prop?.type === "rich_text") return prop.rich_text.map((t) => t.plain_text).join("");
  return "";
}

function statusOf(page: PageObjectResponse): string | undefined {
  const prop = page.properties["Statut"];
  return prop?.type === "select" ? (prop.select?.name ?? undefined) : undefined;
}

/**
 * A row must run when it has a command and either asks for it (status "À exécuter" or empty)
 * or its command was edited since the last run — so changing the text re-runs it.
 */
export function isCommandDue(page: PageObjectResponse): boolean {
  const command = plainText(page, "Commande").trim();
  if (!command) return false;
  const status = statusOf(page);
  if (!status || status === COMMAND_STATUS.pending) return true;
  return plainText(page, "Commande exécutée").trim() !== command;
}

function summarize(result: CommandResult): string {
  if (!result.ok) return result.error ?? "Erreur";
  const parts = [result.text, ...(result.fields ?? []).map((f) => `${f.label} : ${f.value}`)];
  const text = parts.filter(Boolean).join("\n");
  return text || (result.imageUrls?.length ? `${result.imageUrls.length} images` : result.imageUrl ?? result.title);
}

const paragraph = (content: string): BlockObjectRequest => ({
  type: "paragraph",
  paragraph: { rich_text: [{ type: "text", text: { content: content.slice(0, 2000) } }] },
});

function buildResultBlocks(result: CommandResult): BlockObjectRequest[] {
  if (!result.ok) {
    return [{
      type: "quote",
      quote: {
        rich_text: [{ type: "text", text: { content: (result.error ?? "Erreur").slice(0, 2000) } }],
        color: "red_background",
      },
    }];
  }

  const blocks: BlockObjectRequest[] = [];
  const images = result.imageUrls?.length ? result.imageUrls : result.imageUrl ? [result.imageUrl] : [];
  for (const url of images) {
    blocks.push({ type: "image", image: { type: "external", external: { url } } });
  }
  if (result.text) blocks.push(paragraph(result.text));
  for (const field of result.fields ?? []) {
    blocks.push({
      type: "bulleted_list_item",
      bulleted_list_item: {
        rich_text: [
          { type: "text", text: { content: `${field.label} : ` }, annotations: { bold: true } },
          { type: "text", text: { content: field.value.slice(0, 1900) } },
        ],
      },
    });
  }
  if (result.url) blocks.push({ type: "bookmark", bookmark: { url: result.url } });
  blocks.push(...buildItemBlocks(result));
  return blocks;
}

async function clearPageBody(notion: Client, pageId: string): Promise<void> {
  const { results } = await notionRetry(() =>
    notion.blocks.children.list({ block_id: pageId, page_size: 100 })
  );
  for (const block of results) {
    try {
      await notionRetry(() => notion.blocks.delete({ block_id: block.id }));
    } catch {
      // Already gone — ignore
    }
  }
}

async function writeResult(notion: Client, page: PageObjectResponse, result: CommandResult): Promise<void> {
  const image = result.imageUrl;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const properties: Record<string, any> = {
    Statut: { select: { name: result.ok ? COMMAND_STATUS.done : COMMAND_STATUS.error } },
    Résultat: { rich_text: [{ text: { content: summarize(result).slice(0, 2000) } }] },
    "Commande exécutée": { rich_text: [{ text: { content: plainText(page, "Commande").trim().slice(0, 2000) } }] },
    "Exécuté le": { date: { start: new Date().toISOString() } },
    Image: { files: image ? [{ name: result.title.slice(0, 100) || "image", type: "external", external: { url: image } }] : [] },
    Lien: { url: result.url ?? null },
  };

  await notionRetry(() =>
    notion.pages.update({
      page_id: page.id,
      properties,
      ...(image ? { cover: { type: "external" as const, external: { url: image } } } : {}),
    })
  );

  await clearPageBody(notion, page.id);
  const blocks = buildResultBlocks(result);
  if (blocks.length > 0) await insertBlocks(notion, page.id, blocks);
}

/** Adds the example rows so a brand-new database explains itself. */
export async function seedExampleCommands(notion: Client, dbId: string): Promise<void> {
  for (const command of EXAMPLE_COMMANDS) {
    await notionRetry(() =>
      notion.pages.create({
        parent: { type: "data_source_id", data_source_id: dbId },
        properties: {
          Commande: { title: [{ text: { content: command } }] },
          Statut: { select: { name: COMMAND_STATUS.pending } },
        },
      })
    );
  }
}

/** Runs one command row and writes the answer back into the row and its page body. */
export async function executeCommandPage(
  notion: Client,
  page: PageObjectResponse,
  ctx: CommandContext
): Promise<CommandResult> {
  const line = plainText(page, "Commande");
  const result = await runCommand(line, ctx);
  await writeResult(notion, page, result);
  syncLog(`[Commands] "${line}" — ${result.ok ? "OK" : `ERREUR: ${result.error}`}`);
  return result;
}

export interface RunCommandsResult {
  executed: number;
  failed: number;
}

/** Runs every due row (see isCommandDue) and writes the answers back. */
export async function runNotionCommands(
  notion: Client,
  dbId: string,
  ctx: CommandContext,
  onProgress?: (msg: string) => void
): Promise<RunCommandsResult> {
  const pages = await fetchAllDatabasePages(notion, dbId);
  const pending = pages.filter(isCommandDue).slice(0, MAX_COMMANDS_PER_RUN);

  let executed = 0;
  let failed = 0;
  if (pending.length === 0) return { executed, failed };

  onProgress?.(`Exécution de ${pending.length} commande(s) Steam…`);
  await batchProcess(pending, 3, 700, async (page) => {
    try {
      const result = await executeCommandPage(notion, page, ctx);
      if (result.ok) executed++;
      else failed++;
    } catch (err) {
      failed++;
      syncLog(`[Commands] "${plainText(page, "Commande")}" — EXCEPTION: ${String(err)}`);
    }
  });

  return { executed, failed };
}
