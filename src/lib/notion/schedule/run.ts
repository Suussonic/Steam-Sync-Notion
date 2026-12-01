/**
 * Runs the scheduled synchronisations that are due, within a time budget.
 *
 * An account is due when it never ran, when its last run did not go through to the end (partial
 * or failed), or when its last complete run is old enough. Each run gets what is left of the
 * budget: when the library is too big for it, the run stops cleanly and the next call resumes,
 * since a sync only writes what changed.
 */

import { syncLog } from "@/lib/infra/logger";
import { idsFromResult, optionsFromIds } from "@/lib/notion/schedule/sync-ids";
import { getScheduledSync, listScheduledSyncs, saveScheduledSync, type ScheduledSync } from "@/lib/notion/schedule/store";
import { syncSteamToNotion } from "@/lib/notion/sync";
import { finishSync, tryStartSync } from "@/lib/notion/sync/running";

/** A complete run is repeated after this long. Below the daily cron period, so a daily call always finds it due. */
export const MIN_INTERVAL_MS = 20 * 60 * 60 * 1000;
/** A run needs at least this much time left to be worth starting. */
export const MIN_RUN_MS = 30_000;

export function isDue(entry: ScheduledSync, now: number): boolean {
  if (entry.lastOutcome !== "success" || !entry.lastRunAt) return true;
  return now - Date.parse(entry.lastRunAt) >= MIN_INTERVAL_MS;
}

export interface ScheduleSummary {
  /** Accounts that opted in. */
  accounts: number;
  due: number;
  succeeded: number;
  partial: number;
  failed: number;
  /** Due accounts left for the next call: no time left, or a sync of the account already running. */
  postponed: number;
}

interface RunOptions {
  /** Total time available for this call. */
  budgetMs: number;
  now?: () => number;
  /** The synchronisation to run (replaceable in tests). */
  sync?: typeof syncSteamToNotion;
}

const message = (err: unknown) => (err instanceof Error ? err.message : "Erreur inconnue").slice(0, 300);

export async function runDueScheduledSyncs({
  budgetMs,
  now = Date.now,
  sync = syncSteamToNotion,
}: RunOptions): Promise<ScheduleSummary> {
  const deadline = now() + budgetMs;
  const entries = await listScheduledSyncs();
  // Accounts waiting longest go first, so none is starved when the budget is short
  const due = entries.filter((entry) => isDue(entry, now())).sort((a, b) => (a.lastAttemptAt ?? "").localeCompare(b.lastAttemptAt ?? ""));
  const summary: ScheduleSummary = { accounts: entries.length, due: due.length, succeeded: 0, partial: 0, failed: 0, postponed: 0 };

  for (const entry of due) {
    if (deadline - now() < MIN_RUN_MS || !tryStartSync(entry.steamId)) {
      summary.postponed++;
      continue;
    }

    const attemptedAt = new Date(now()).toISOString();
    let outcome: ScheduledSync["lastOutcome"] = "error";
    let error: string | undefined;
    let ids = entry.ids;
    try {
      const result = await sync({
        notionToken: entry.notionToken,
        steamId: entry.steamId,
        steamProfile: entry.steamProfile,
        config: entry.config,
        ...optionsFromIds(entry.ids),
        deadline,
      });
      if (result.success) {
        ids = { ...ids, ...idsFromResult(result) };
        outcome = result.partial ? "partial" : "success";
      } else {
        error = (result.error ?? "Erreur inconnue").slice(0, 300);
      }
    } catch (err) {
      error = message(err);
    } finally {
      finishSync(entry.steamId);
    }

    summary[outcome === "success" ? "succeeded" : outcome === "partial" ? "partial" : "failed"]++;
    syncLog(`[Planifié] compte ...${entry.steamId.slice(-4)} : ${outcome}${error ? ` (${error})` : ""}`);

    // Settings may have changed while the run was going: write onto the latest record, and never
    // bring back an account that turned the option off in the meantime
    const latest = await getScheduledSync(entry.workspaceId);
    if (!latest) continue;
    await saveScheduledSync({
      ...latest,
      ids: { ...latest.ids, ...ids },
      lastAttemptAt: attemptedAt,
      lastOutcome: outcome,
      lastError: error,
      ...(outcome === "success" ? { lastRunAt: new Date(now()).toISOString() } : {}),
    });
  }
  return summary;
}
