import { type NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";

export async function POST(request: NextRequest) {
  const session = await getSession();
  await session.destroy();
  return NextResponse.redirect(new URL("/", request.url), 303);
}
