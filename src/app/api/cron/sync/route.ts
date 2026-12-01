import { NextResponse, type NextRequest } from "next/server";
import { isCronAuthorized, isCronConfigured } from "@/lib/auth/cron";
import { runDueScheduledSyncs } from "@/lib/notion/schedule/run";

/** A call stops itself after this many seconds so the next one can resume (CRON_BUDGET_SECONDS, 30 to 280). */
const budgetMs = () => Math.min(Math.max(Number(process.env.CRON_BUDGET_SECONDS) || 270, 30), 280) * 1000;

// ─── GET /api/cron/sync — called by the scheduler (any HTTP scheduler) ─────────

export async function GET(request: NextRequest) {
  if (!isCronConfigured()) {
    return NextResponse.json({ error: "CRON_SECRET n'est pas configuré (16 caractères minimum)." }, { status: 503 });
  }
  if (!isCronAuthorized(request.headers.get("authorization"))) {
    return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  }
  return NextResponse.json(await runDueScheduledSyncs({ budgetMs: budgetMs() }));
}
