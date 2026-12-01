/**
 * Shared HTTP helpers: timeouts, retries with backoff, bounded concurrency
 * and request pacing (used to stay under Steam's rate limits).
 */

import { USER_AGENT } from "@/lib/config/app";

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ─── Concurrency ──────────────────────────────────────────────────────────────

/** Runs `fn` over `items` with at most `limit` tasks in flight, preserving order. */
export async function mapLimit<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;

  async function worker(): Promise<void> {
    while (cursor < items.length) {
      const index = cursor++;
      results[index] = await fn(items[index], index);
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(Math.max(limit, 1), items.length) }, worker)
  );
  return results;
}

// ─── Pacing ───────────────────────────────────────────────────────────────────

export interface Pacer {
  /** Resolves when the caller is allowed to send its next request. */
  wait(): Promise<void>;
  /** Pushes every upcoming request back by `ms` (e.g. after an HTTP 429). */
  penalize(ms: number): void;
  /** How long a caller would currently have to wait for its slot. */
  backlog(): number;
}

/** Spaces request starts at least `intervalMs` apart, shared by all callers. */
export function createPacer(intervalMs: number): Pacer {
  let nextSlot = 0;
  return {
    async wait() {
      const now = Date.now();
      const slot = Math.max(now, nextSlot);
      nextSlot = slot + intervalMs;
      if (slot > now) await sleep(slot - now);
    },
    penalize(ms: number) {
      nextSlot = Math.max(nextSlot, Date.now() + ms);
    },
    backlog() {
      return Math.max(0, nextSlot - Date.now());
    },
  };
}

// ─── Fetch with retry ─────────────────────────────────────────────────────────

export interface FetchRetryOptions extends RequestInit {
  /** Per-attempt timeout. Default: 15 s. */
  timeoutMs?: number;
  /** Extra attempts after the first one. Default: 2. */
  retries?: number;
  /** Base delay for exponential backoff. Default: 800 ms. */
  retryDelayMs?: number;
  /** Optional pacer awaited before every attempt. */
  pacer?: Pacer;
  /** Called on every HTTP 429 (before waiting). */
  onRateLimit?: (attempt: number) => void;
}

function retryAfterMs(res: Response): number | null {
  const header = res.headers.get("retry-after");
  if (!header) return null;
  const seconds = Number(header);
  return Number.isFinite(seconds) ? seconds * 1000 : null;
}

/**
 * fetch() with timeout and retries on network errors, HTTP 429 and 5xx.
 * Returns the last response (which may be non-ok) or throws the last network error.
 */
export async function fetchRetry(
  url: string,
  options: FetchRetryOptions = {}
): Promise<Response> {
  const {
    timeoutMs = 15_000,
    retries = 2,
    retryDelayMs = 800,
    pacer,
    onRateLimit,
    ...init
  } = options;

  // Identify the application honestly to the services it calls
  const headers = new Headers(init.headers);
  if (!headers.has("User-Agent")) headers.set("User-Agent", USER_AGENT);

  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (pacer) await pacer.wait();
    try {
      const res = await fetch(url, {
        cache: "no-store",
        ...init,
        headers,
        signal: AbortSignal.timeout(timeoutMs),
      });
      const retryable = res.status === 429 || res.status >= 500;
      if (!retryable || attempt === retries) return res;

      if (res.status === 429) onRateLimit?.(attempt);
      const delay = Math.min(
        retryAfterMs(res) ?? retryDelayMs * 2 ** attempt,
        30_000
      );
      pacer?.penalize(delay);
      await sleep(delay);
    } catch (err) {
      lastError = err;
      if (attempt === retries) throw err;
      await sleep(Math.min(retryDelayMs * 2 ** attempt, 10_000));
    }
  }
  throw lastError ?? new Error(`fetch failed: ${url}`);
}

/**
 * Parses a response body as JSON. Returns null for an empty body, an invalid body and the HTML
 * pages Steam serves for rate limits or unknown endpoints, even with a 200 status.
 */
export async function readJson<T>(res: Response): Promise<T | null> {
  try {
    const text = await res.text();
    if (!text || text.trimStart().startsWith("<")) return null;
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

/**
 * GET a JSON document. Returns null on any failure, including HTML error
 * pages served with a 200 status (Steam does this for unknown endpoints).
 */
export async function fetchJson<T>(
  url: string,
  options: FetchRetryOptions = {}
): Promise<T | null> {
  try {
    const res = await fetchRetry(url, options);
    return res.ok ? await readJson<T>(res) : null;
  } catch {
    return null;
  }
}
