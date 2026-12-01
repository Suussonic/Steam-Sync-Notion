/**
 * Daily budget of Steam Web API calls. The Steam Web API terms allow 100,000 calls per day
 * and per key; the guard stops a little earlier.
 *
 * Every process counts its own calls. When a shared store with counters is configured
 * (Upstash Redis), calls are reported to it in small batches and the calls made by the other
 * server instances are read back, so serverless deployments share one budget. Without it the
 * counter is per process: a best-effort protection rather than an exact account.
 */

import { syncLog } from "@/lib/infra/logger";
import { getStore } from "@/lib/infra/store";

const DAILY_LIMIT = 100_000;
const SAFETY_MARGIN = 10_000;
/** Calls kept in memory before being reported to the shared counter. */
const REPORT_EVERY_CALLS = 50;
const REPORT_EVERY_MS = 15_000;
const COUNTER_TTL_SECONDS = 2 * 24 * 3600;

export class SteamQuotaError extends Error {
  constructor() {
    super("Le quota quotidien de l'API Steam est atteint. Réessaie demain.");
    this.name = "SteamQuotaError";
  }
}

const dayOf = () => new Date().toISOString().slice(0, 10);

let day = dayOf();
/** Calls made by this process today. */
let calls = 0;
/** Calls already added to the shared counter. */
let reported = 0;
/** Calls made by the other instances, as of the last report. */
let others = 0;
let lastReport = 0;
let reporting = false;

/** Adds this process's new calls to the shared counter and learns how many the others made. */
async function reportToSharedCounter(): Promise<void> {
  const store = getStore();
  const pending = calls - reported;
  if (!store.incrBy || reporting || pending <= 0) return;

  reporting = true;
  lastReport = Date.now();
  const reportDay = day;
  try {
    const total = await store.incrBy(`steam-quota:${reportDay}`, pending, COUNTER_TTL_SECONDS);
    if (reportDay === day) {
      reported += pending;
      others = Math.max(total - reported, 0);
    }
  } catch {
    // The shared store is unreachable: keep counting locally and retry at the next report
  } finally {
    reporting = false;
  }
}

/** Records one Steam Web API call; throws once the daily budget is used up. */
export function consumeSteamApiCall(): void {
  const today = dayOf();
  if (today !== day) {
    day = today;
    calls = reported = others = 0;
  }
  if (calls + others >= DAILY_LIMIT - SAFETY_MARGIN) throw new SteamQuotaError();
  calls++;
  if (calls % 5_000 === 0) syncLog(`[Steam] ${calls + others} appels API aujourd'hui`);
  if (calls - reported >= REPORT_EVERY_CALLS || Date.now() - lastReport >= REPORT_EVERY_MS) void reportToSharedCounter();
}

export function steamApiCallsToday(): number {
  return calls + others;
}
