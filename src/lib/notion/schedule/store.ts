/**
 * Scheduled synchronisation: the server-side record of an account that opted in.
 *
 * A scheduled run happens without the user's browser, so everything an interactive sync keeps
 * in the session cookie is kept here instead: the Notion token (encrypted at rest), the Steam
 * account, the settings and the identifiers of what earlier syncs created. Only what an opt-in user
 * asked for is stored, and the record is deleted when the option is turned off or Notion is disconnected.
 */

import type { SteamProfile } from "@/lib/auth/steam-openid";
import type { NotionSyncConfig } from "@/lib/config/sync-config";
import { decrypt, encrypt } from "@/lib/infra/secrets";
import { getStore } from "@/lib/infra/store";
import type { SyncIds } from "@/lib/notion/schedule/sync-ids";

export type ScheduledOutcome = "success" | "partial" | "error";

export interface ScheduledSync {
  workspaceId: string;
  notionToken: string;
  steamId: string;
  steamProfile: SteamProfile;
  config: NotionSyncConfig;
  ids: SyncIds;
  enabledAt: string;
  lastAttemptAt?: string;
  /** End of the last run that went through to the end. */
  lastRunAt?: string;
  lastOutcome?: ScheduledOutcome;
  lastError?: string;
}

const entryKey = (workspaceId: string) => `scheduled-sync:${workspaceId}`;
const INDEX_KEY = "scheduled-sync:index";

async function readIndex(): Promise<string[]> {
  try {
    const parsed = JSON.parse((await getStore().get(INDEX_KEY)) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

export async function saveScheduledSync(entry: ScheduledSync): Promise<void> {
  const store = getStore();
  await store.set(entryKey(entry.workspaceId), JSON.stringify({ ...entry, notionToken: encrypt(entry.notionToken) }));
  const index = await readIndex();
  if (!index.includes(entry.workspaceId)) await store.set(INDEX_KEY, JSON.stringify([...index, entry.workspaceId]));
}

export async function getScheduledSync(workspaceId: string): Promise<ScheduledSync | null> {
  const raw = await getStore().get(entryKey(workspaceId));
  if (!raw) return null;
  try {
    const stored = JSON.parse(raw) as ScheduledSync;
    return { ...stored, notionToken: decrypt(stored.notionToken) };
  } catch {
    return null; // corrupted, or SESSION_SECRET changed
  }
}

export async function deleteScheduledSync(workspaceId: string): Promise<void> {
  const store = getStore();
  await store.del(entryKey(workspaceId));
  const index = await readIndex();
  if (index.includes(workspaceId)) {
    await store.set(INDEX_KEY, JSON.stringify(index.filter((id) => id !== workspaceId)));
  }
}

/** Every readable record. Records that cannot be decrypted are skipped. */
export async function listScheduledSyncs(): Promise<ScheduledSync[]> {
  const entries = await Promise.all((await readIndex()).map((id) => getScheduledSync(id)));
  return entries.filter((entry): entry is ScheduledSync => entry !== null);
}

/**
 * Brings the record of a workspace up to date after an interactive change (new token, settings or
 * identifiers). Does nothing when the workspace did not opt in.
 */
export async function refreshScheduledSync(
  workspaceId: string,
  patch: Partial<Pick<ScheduledSync, "notionToken" | "config" | "steamProfile">> & { ids?: SyncIds }
): Promise<void> {
  const current = await getScheduledSync(workspaceId);
  if (!current) return;
  await saveScheduledSync({
    ...current,
    ...(patch.notionToken ? { notionToken: patch.notionToken } : {}),
    ...(patch.config ? { config: patch.config } : {}),
    ...(patch.steamProfile ? { steamProfile: patch.steamProfile } : {}),
    ids: { ...current.ids, ...(patch.ids ?? {}) },
  });
}
