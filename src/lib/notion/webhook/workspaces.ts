/**
 * Server-side link between a Notion workspace and a Steam account.
 *
 * Stored only when the user opts in to automatic commands: Notion webhooks carry no
 * cookie, so the workspace token and Steam ID must be retrievable from the server.
 * The Notion token is encrypted at rest with a key derived from SESSION_SECRET.
 */

import { decrypt, encrypt } from "@/lib/infra/secrets";
import { getStore } from "@/lib/infra/store";
import type { StoreLocale } from "@/lib/config/store-locale";

export interface WorkspaceLink {
  workspaceId: string;
  notionToken: string;
  steamId: string;
  /** Data source id of the "Commandes Steam" database (empty until the first sync). */
  commandsDbId: string;
  /** Language and country the user chose for Steam data, used by commands that carry no `lang:`. */
  locale?: StoreLocale;
}

const storeKey = (workspaceId: string) => `workspace-link:${workspaceId}`;

export async function saveWorkspaceLink(link: WorkspaceLink): Promise<void> {
  await getStore().set(
    storeKey(link.workspaceId),
    JSON.stringify({ ...link, notionToken: encrypt(link.notionToken) })
  );
}

export async function getWorkspaceLink(workspaceId: string): Promise<WorkspaceLink | null> {
  const raw = await getStore().get(storeKey(workspaceId));
  if (!raw) return null;
  try {
    const stored = JSON.parse(raw) as WorkspaceLink;
    return { ...stored, notionToken: decrypt(stored.notionToken) };
  } catch {
    return null; // corrupted, or SESSION_SECRET changed
  }
}

export async function deleteWorkspaceLink(workspaceId: string): Promise<void> {
  await getStore().del(storeKey(workspaceId));
}

/** Records a new language/country on the link of a workspace (does nothing when it has no link). */
export async function updateWorkspaceLocale(workspaceId: string, locale: StoreLocale): Promise<void> {
  const link = await getWorkspaceLink(workspaceId);
  if (link) await saveWorkspaceLink({ ...link, locale });
}
