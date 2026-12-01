/**
 * Which synchronisations are running in this server process. A second run for the same account
 * would only fight the first one over the same Notion pages.
 */

const running = new Set<string>();

/** Marks a sync of this account as started; false when one is already running. */
export function tryStartSync(steamId: string): boolean {
  if (running.has(steamId)) return false;
  running.add(steamId);
  return true;
}

export function finishSync(steamId: string): void {
  running.delete(steamId);
}
