/**
 * Server-side link between a Notion workspace and a Steam account.
 *
 * Stored only when the user opts in to automatic commands: Notion webhooks carry no
 * cookie, so the workspace token and Steam ID must be retrievable from the server.
 * The Notion token is encrypted at rest with a key derived from SESSION_SECRET.
 */

import { createCipheriv, createDecipheriv, createHash, randomBytes } from "crypto";
import { getStore } from "@/lib/infra/store";

export interface WorkspaceLink {
  workspaceId: string;
  notionToken: string;
  steamId: string;
  /** Data source id of the "Commandes Steam" database (empty until the first sync). */
  commandsDbId: string;
}

const key = () => createHash("sha256").update(process.env.SESSION_SECRET ?? "").digest();
const storeKey = (workspaceId: string) => `workspace-link:${workspaceId}`;

function encrypt(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map((b) => b.toString("base64")).join(".");
}

function decrypt(payload: string): string {
  const [iv, tag, data] = payload.split(".").map((p) => Buffer.from(p, "base64"));
  const decipher = createDecipheriv("aes-256-gcm", key(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
}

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
