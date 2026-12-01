/**
 * Minimal persistent key-value store.
 *
 * The app is otherwise stateless (everything lives in the session cookie), but Notion
 * webhooks arrive without any cookie — we need to find the right workspace token on
 * the server side. Backends, in order of preference:
 *   1. Upstash Redis REST API (KV_REST_API_URL + KV_REST_API_TOKEN, or UPSTASH_REDIS_REST_*)
 *   2. A JSON file (`.data/store.json`, or the temp dir when the project folder is read-only)
 */

import { promises as fs } from "fs";
import os from "os";
import path from "path";

interface KeyValueStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  del(key: string): Promise<void>;
  /** Atomic counter shared by every server instance; only offered by the REST backends. */
  incrBy?(key: string, amount: number, ttlSeconds: number): Promise<number>;
}

// ─── Upstash Redis (REST) ─────────────────────────────────────────────────────

function restStore(url: string, token: string): KeyValueStore {
  async function command<T>(...args: string[]): Promise<T> {
    const res = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(args),
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`KV store HTTP ${res.status}`);
    return ((await res.json()) as { result: T }).result;
  }
  return {
    get: (key) => command<string | null>("GET", key),
    set: async (key, value) => void (await command("SET", key, value)),
    del: async (key) => void (await command("DEL", key)),
    incrBy: async (key, amount, ttlSeconds) => {
      const total = await command<number>("INCRBY", key, String(amount));
      // First write of the key: let it expire so old days do not pile up
      if (total === amount) await command("EXPIRE", key, String(ttlSeconds));
      return total;
    },
  };
}

// ─── JSON file ────────────────────────────────────────────────────────────────

function fileStore(): KeyValueStore {
  const candidates = [path.join(process.cwd(), ".data"), path.join(os.tmpdir(), "steam-sync-notion-data")];
  let chain: Promise<unknown> = Promise.resolve();

  async function read(): Promise<{ file: string; data: Record<string, string> }> {
    for (const dir of candidates) {
      const file = path.join(dir, "store.json");
      try {
        return { file, data: JSON.parse(await fs.readFile(file, "utf8")) };
      } catch {
        // Not there yet — try the next location
      }
    }
    return { file: path.join(candidates[0], "store.json"), data: {} };
  }

  async function write(file: string, data: Record<string, string>): Promise<void> {
    for (const target of [file, path.join(candidates[1], "store.json")]) {
      try {
        await fs.mkdir(path.dirname(target), { recursive: true });
        await fs.writeFile(target, JSON.stringify(data), { mode: 0o600 });
        return;
      } catch {
        // Read-only location — fall back to the temp dir
      }
    }
    throw new Error("Impossible d'écrire le stockage local.");
  }

  /** Serialises read-modify-write cycles so concurrent webhooks cannot lose updates. */
  function locked<T>(fn: () => Promise<T>): Promise<T> {
    const run = chain.then(fn, fn);
    chain = run.catch(() => undefined);
    return run;
  }

  return {
    get: (key) => locked(async () => (await read()).data[key] ?? null),
    set: (key, value) =>
      locked(async () => {
        const { file, data } = await read();
        data[key] = value;
        await write(file, data);
      }),
    del: (key) =>
      locked(async () => {
        const { file, data } = await read();
        delete data[key];
        await write(file, data);
      }),
  };
}

let store: KeyValueStore | undefined;

export function getStore(): KeyValueStore {
  if (!store) {
    const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
    const token = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;
    store = url && token ? restStore(url, token) : fileStore();
  }
  return store;
}
