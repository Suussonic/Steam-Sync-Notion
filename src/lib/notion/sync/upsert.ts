/**
 * Generic "synchronise a list into a Notion database" helper: reads the existing rows once,
 * then creates the missing ones and updates only the rows whose content changed.
 */

import type { Client } from "@notionhq/client";
import type { BlockObjectRequest, PageObjectResponse } from "@notionhq/client/build/src/api-endpoints";
import { batchProcess, fetchAllDatabasePages, isPageUnchanged, notionRetry } from "@/lib/notion/client";

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface UpsertPayload {
  properties: Record<string, any>;
  /** Image URL used as page cover. */
  cover?: string | null;
  /** Image URL used as page icon. */
  icon?: string | null;
  /** Blocks written into the body of a new page. */
  children?: BlockObjectRequest[];
  /** Blocks appended to an existing page that does not have them yet (rows created by an older version). */
  backfill?: { needed: (page: PageObjectResponse) => boolean; blocks: BlockObjectRequest[] };
}

export interface UpsertOptions<T> {
  notion: Client;
  /** Data source id of the target database. */
  dbId: string;
  items: T[];
  /** Key of an existing row, or undefined when the row is not one of ours. */
  existingKey: (page: PageObjectResponse) => string | undefined;
  /** Key of an item — must match `existingKey` of the row it produced. */
  keyOf: (item: T) => string;
  build: (item: T) => UpsertPayload;
  batchSize?: number;
  delayMs?: number;
  /** Called every `progressEvery` synchronised rows. */
  onProgress?: (done: number, total: number) => void;
  progressEvery?: number;
}

const external = (url: string) => ({ type: "external" as const, external: { url } });

/** Returns the number of rows now up to date (created, updated or already identical). */
export async function upsertPages<T>(options: UpsertOptions<T>): Promise<number> {
  const { notion, dbId, items, existingKey, keyOf, build, batchSize = 5, delayMs = 1200, onProgress, progressEvery = 50 } = options;
  if (items.length === 0) return 0;

  const existing = new Map<string, PageObjectResponse>();
  for (const page of await fetchAllDatabasePages(notion, dbId)) {
    const key = existingKey(page);
    if (key) existing.set(key, page);
  }

  let done = 0;
  await batchProcess(items, batchSize, delayMs, async (item) => {
    const { properties, cover, icon, children, backfill } = build(item);
    const images = {
      ...(cover ? { cover: external(cover) } : {}),
      ...(icon ? { icon: external(icon) } : {}),
    };

    const page = existing.get(keyOf(item));
    let wrote = true;
    if (page) {
      const needsBackfill = !!backfill && backfill.blocks.length > 0 && backfill.needed(page);
      if (!needsBackfill && isPageUnchanged(page, properties, cover)) {
        wrote = false;
      } else {
        await notionRetry(() => notion.pages.update({ page_id: page.id, properties, ...images }));
        if (needsBackfill) {
          await notionRetry(
            () => notion.blocks.children.append({ block_id: page.id, children: backfill.blocks }),
            { write: true }
          );
        }
      }
    } else {
      await notionRetry(
        () =>
          notion.pages.create({
            parent: { type: "data_source_id", data_source_id: dbId },
            properties,
            ...images,
            ...(children?.length ? { children } : {}),
          }),
        { write: true }
      );
    }

    done++;
    if (onProgress && done % progressEvery === 0) onProgress(done, items.length);
    return wrote;
  });

  return done;
}

/** Reads a rich_text or title property as plain text. */
export function textProperty(page: PageObjectResponse, name: string): string {
  const prop = page.properties[name];
  if (prop?.type === "rich_text") return prop.rich_text.map((t) => t.plain_text).join("");
  if (prop?.type === "title") return prop.title.map((t) => t.plain_text).join("");
  return "";
}

/** Reads a number property. */
export function numberProperty(page: PageObjectResponse, name: string): number | undefined {
  const prop = page.properties[name];
  return prop?.type === "number" ? (prop.number ?? undefined) : undefined;
}

/** Reads a checkbox property. */
export function checkboxProperty(page: PageObjectResponse, name: string): boolean {
  const prop = page.properties[name];
  return prop?.type === "checkbox" ? prop.checkbox : false;
}

/** Number of files held by a files property (0 when the property is missing or empty). */
export function fileCountProperty(page: PageObjectResponse, name: string): number {
  const prop = page.properties[name];
  return prop?.type === "files" ? prop.files.length : 0;
}

export const richText = (content: string) => ({ rich_text: [{ text: { content: content.slice(0, 2000) } }] });
export const titleText = (content: string) => ({ title: [{ text: { content: content.slice(0, 2000) } }] });

/** ISO date (YYYY-MM-DD) of a unix timestamp in seconds, or null when unknown. */
export function isoDate(unixSeconds?: number): string | null {
  return unixSeconds && unixSeconds > 0 ? new Date(unixSeconds * 1000).toISOString().split("T")[0] : null;
}
