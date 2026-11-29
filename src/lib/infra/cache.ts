/**
 * Small TTL cache (memory + temp-dir persistence) with in-flight de-duplication.
 * Persisted entries survive dev-server restarts and make re-syncs near-instant.
 */

import { createHash } from "crypto";
import { promises as fs } from "fs";
import os from "os";
import path from "path";

interface Entry<T> {
  expires: number;
  value: T;
}

const CACHE_DIR = path.join(os.tmpdir(), "steam-sync-notion-cache");
const memory = new Map<string, Entry<unknown>>();
const inflight = new Map<string, Promise<unknown>>();

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

function filePath(key: string): string {
  return path.join(CACHE_DIR, `${createHash("sha1").update(key).digest("hex")}.json`);
}

async function readDisk<T>(key: string): Promise<Entry<T> | null> {
  try {
    const raw = await fs.readFile(filePath(key), "utf8");
    return JSON.parse(raw) as Entry<T>;
  } catch {
    return null;
  }
}

async function writeDisk<T>(key: string, entry: Entry<T>): Promise<void> {
  try {
    await fs.mkdir(CACHE_DIR, { recursive: true });
    await fs.writeFile(filePath(key), JSON.stringify(entry));
  } catch {
    // Read-only filesystem — memory cache is enough
  }
}

/** Reads a fresh entry from memory or disk without running any loader. */
export async function peekCache<T>(key: string, persist = true): Promise<T | undefined> {
  const hit = memory.get(key) as Entry<T> | undefined;
  if (hit && hit.expires > Date.now()) return hit.value;
  if (!persist) return undefined;

  const disk = await readDisk<T>(key);
  if (disk && disk.expires > Date.now()) {
    memory.set(key, disk);
    return disk.value;
  }
  return undefined;
}

/** Stores a value for `ttlMs`. */
export function storeCache<T>(key: string, ttlMs: number, value: T, persist = true): void {
  const entry: Entry<T> = { expires: Date.now() + ttlMs, value };
  memory.set(key, entry);
  if (persist) void writeDisk(key, entry);
}

export interface CachedOptions<T> {
  /** Store on disk as well (default: true). */
  persist?: boolean;
  /** Return false to skip caching a result (default: cache everything but null/undefined). */
  shouldCache?: (value: T) => boolean;
}

/** Returns the cached value for `key` or runs `loader` once and caches its result for `ttlMs`. */
export async function cached<T>(
  key: string,
  ttlMs: number,
  loader: () => Promise<T>,
  options: CachedOptions<T> = {}
): Promise<T> {
  const { persist = true, shouldCache = (v: T) => v !== null && v !== undefined } = options;

  const hit = await peekCache<T>(key, persist);
  if (hit !== undefined) return hit;

  const pending = inflight.get(key) as Promise<T> | undefined;
  if (pending) return pending;

  const task = (async () => {
    const value = await loader();
    if (shouldCache(value)) storeCache(key, ttlMs, value, persist);
    return value;
  })().finally(() => inflight.delete(key));

  inflight.set(key, task);
  return task;
}