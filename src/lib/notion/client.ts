/**
 * Notion helpers shared by the sync engine and the commands runner:
 * pagination, retry/backoff, throttled batches and change detection.
 */

import { Client } from "@notionhq/client";
import type { PageObjectResponse } from "@notionhq/client/build/src/api-endpoints";
import { createPacer, sleep, type Pacer } from "@/lib/infra/http";

/** Pinned API version (the Notion-Version header is mandatory). 2026-03-11 uses `position` and `in_trash`. */
export const NOTION_VERSION = "2026-03-11";

/**
 * Notion client that spaces its requests (Notion allows ~3 requests per second per connection
 * on most plans) and backs off together after an HTTP 429 / 529, honouring `Retry-After`.
 * Without it, the parallel page creations of a sync trigger rate-limit storms.
 */
const notionPacers = new Map<string, Pacer>();

export function createNotionClient(auth: string): Client {
  let pacer = notionPacers.get(auth);
  if (!pacer) {
    pacer = createPacer(350);
    notionPacers.set(auth, pacer);
  }
  const shared = pacer;

  return new Client({
    auth,
    notionVersion: NOTION_VERSION,
    timeoutMs: 60_000,
    retry: { maxRetries: 3 },
    fetch: (async (url: string, init?: RequestInit) => {
      await shared.wait();
      const res = await fetch(url, init);
      if (res.status === 429 || res.status === 529) {
        const retryAfter = Number(res.headers.get("retry-after"));
        shared.penalize(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 2_000);
      }
      return res;
    }) as never,
  });
}

/* eslint-disable @typescript-eslint/no-explicit-any */
function textOf(parts: Array<{ plain_text: string }> | undefined): string {
  return (parts ?? []).map((p) => p.plain_text).join("");
}

/** True when an existing Notion property already holds the value we are about to write. */
function propertyMatches(current: any, desired: any): boolean {
  switch (current.type) {
    case "title":
      return textOf(current.title) === (desired.title ?? []).map((t: any) => t.text.content).join("");
    case "rich_text":
      return textOf(current.rich_text) === (desired.rich_text ?? []).map((t: any) => t.text.content).join("");
    case "number":
      return current.number === desired.number;
    case "checkbox":
      return current.checkbox === desired.checkbox;
    case "url":
      return current.url === desired.url;
    case "select":
      return current.select?.name === desired.select?.name;
    case "multi_select": {
      // Notion keeps one option per name, so duplicates in the desired list must not count
      const have = new Set<string>(current.multi_select.map((o: any) => o.name));
      const want = new Set<string>((desired.multi_select ?? []).map((o: any) => o.name));
      return have.size === want.size && [...want].every((n) => have.has(n));
    }
    case "date":
      return current.date?.start === desired.date?.start;
    case "files": {
      const have: string[] = current.files.map((f: any) => f.external?.url ?? f.file?.url ?? "");
      const want: string[] = (desired.files ?? []).map((f: any) => f.external?.url ?? "");
      return have.length === want.length && want.every((u, i) => u === have[i]);
    }
    default:
      return false;
  }
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/**
 * True when writing `desired` (and `coverUrl`) to `page` would change nothing,
 * so the Notion update call can be skipped.
 */
export function isPageUnchanged(
  page: PageObjectResponse,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  desired: Record<string, any>,
  coverUrl?: string | null
): boolean {
  if (coverUrl && (page.cover?.type !== "external" || page.cover.external.url !== coverUrl)) {
    return false;
  }
  return Object.entries(desired).every(([name, value]) => {
    const current = page.properties[name];
    return !!current && propertyMatches(current, value);
  });
}

export async function fetchAllDatabasePages(
  notion: Client,
  databaseId: string
): Promise<PageObjectResponse[]> {
  const pages: PageObjectResponse[] = [];
  let cursor: string | undefined;

  do {
    const response = await notionRetry(() =>
      notion.dataSources.query({
        data_source_id: databaseId,
        page_size: 50,
        start_cursor: cursor,
      })
    );
    for (const result of response.results) {
      if (result.object === "page") {
        pages.push(result as PageObjectResponse);
      }
    }
    cursor = response.has_more
      ? (response.next_cursor ?? undefined)
      : undefined;
    // Small delay between pagination requests to avoid rendering timeout
    if (cursor) await sleep(300);
  } while (cursor);

  return pages;
}

/**
 * Runs `processor` over `items` in batches of `batchSize`, pausing `delayMs`
 * between batches to respect Notion's rate limit. A processor may return
 * `false` to say it did not call Notion; a batch where every item did so is not throttled.
 */
export async function batchProcess<T>(
  items: T[],
  batchSize: number,
  delayMs: number,
  processor: (item: T) => Promise<void | boolean>
): Promise<void> {
  for (let i = 0; i < items.length; i += batchSize) {
    const startedAt = Date.now();
    const batch = items.slice(i, i + batchSize);
    const outcomes = await Promise.all(batch.map(processor));
    if (i + batchSize < items.length && !outcomes.every((o) => o === false)) {
      await sleep(Math.max(0, delayMs - (Date.now() - startedAt)));
    }
  }
}

export interface NotionRetryOptions {
  /**
   * The call is not idempotent (creating a page or database, appending blocks). Such calls are
   * only retried when Notion says nothing was written (429, 529, 409); a 5xx may have been applied.
   */
  write?: boolean;
}

/**
 * Runs a Notion call with the retry policy of the Notion documentation: honour 429 / 529 with
 * exponential backoff and jitter, retry conflicts, and retry server errors only for idempotent calls.
 */
export async function notionRetry<T>(fn: () => Promise<T>, options: NotionRetryOptions = {}): Promise<T> {
  const MAX_ATTEMPTS = 6;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    try {
      return await fn();
    } catch (err) {
      const { status, code, message = "" } = err as { status?: number; code?: string; message?: string };

      const isRateLimit = status === 429 || status === 529 || code === "rate_limited" || code === "service_overload";
      // "Conflict occurred while saving" (409 conflict_error): several writes hit the same object at once
      const isConflict = status === 409 || code === "conflict_error";
      const isServerError =
        status === 500 || status === 502 || status === 503 || status === 504 ||
        message.includes("response time budget") || message.includes("timed out");

      if (isRateLimit || isConflict || (isServerError && !options.write)) {
        const base = isRateLimit ? 2000 : isConflict ? 1000 : 3000;
        const jitter = Math.random() * 500; // de-synchronise parallel retries
        await sleep(Math.min(base * 2 ** attempt + jitter, 30_000));
        continue;
      }
      throw err;
    }
  }
  return fn(); // final attempt, let it throw
}
