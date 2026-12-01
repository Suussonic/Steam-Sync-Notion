import { NextResponse } from "next/server";
import { APP_VERSION } from "@/lib/config/app";
import { missingRequiredEnv } from "@/lib/config/env";

// Health probe for hosts and containers: 200 when the deployment is usable, 503 and the names of the missing variables otherwise.
export const dynamic = "force-dynamic";

export function GET() {
  const missing = missingRequiredEnv();
  const headers = { "Cache-Control": "no-store" };
  if (missing.length > 0) {
    return NextResponse.json({ status: "misconfigured", version: APP_VERSION, missing }, { status: 503, headers });
  }
  return NextResponse.json({ status: "ok", version: APP_VERSION }, { headers });
}
