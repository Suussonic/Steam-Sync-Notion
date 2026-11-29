/**
 * Daily budget of Steam Web API calls. The Steam Web API terms allow 100,000 calls per day
 * and per key; the guard stops a little earlier. The counter is kept per server process,
 * so it is a best-effort protection rather than an exact account.
 */

import { syncLog } from "@/lib/infra/logger";

const DAILY_LIMIT = 100_000;
const SAFETY_MARGIN = 10_000;

export class SteamQuotaError extends Error {
  constructor() {
    super("Le quota quotidien de l'API Steam est atteint. Réessaie demain.");
    this.name = "SteamQuotaError";
  }
}

let day = new Date().toISOString().slice(0, 10);
let calls = 0;

/** Records one Steam Web API call; throws once the daily budget is used up. */
export function consumeSteamApiCall(): void {
  const today = new Date().toISOString().slice(0, 10);
  if (today !== day) {
    day = today;
    calls = 0;
  }
  if (calls >= DAILY_LIMIT - SAFETY_MARGIN) throw new SteamQuotaError();
  calls++;
  if (calls % 5_000 === 0) syncLog(`[Steam] ${calls} appels API aujourd'hui`);
}

export function steamApiCallsToday(): number {
  return calls;
}
