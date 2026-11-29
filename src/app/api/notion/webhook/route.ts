import { type NextRequest, NextResponse, after } from "next/server";
import { handleWebhookEvent, verifySignature, type NotionWebhookEvent } from "@/lib/notion/webhook/handler";

export const maxDuration = 60;

// ─── POST /api/notion/webhook — receives Notion webhook events ───────────────
//
// 1. Subscription verification: Notion posts `{ verification_token }` once. We print it in the
//    server logs; paste it in the Notion developer portal (Webhooks tab → Verify) and set it as
//    NOTION_WEBHOOK_VERIFICATION_TOKEN so every later event can be signature-checked.
// 2. Events: signature-checked, acknowledged immediately, processed after the response.

export async function POST(request: NextRequest) {
  const rawBody = await request.text();

  let body: Record<string, unknown>;
  try {
    body = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Corps JSON invalide" }, { status: 400 });
  }

  if (typeof body.verification_token === "string") {
    // One-time handshake: the operator copies the token from the log (shape-checked against log forging)
    if (/^[\w.-]{8,256}$/.test(body.verification_token)) {
      console.log(`[Notion webhook] verification_token = ${body.verification_token}`);
    }
    return NextResponse.json({ ok: true });
  }

  const verificationToken = process.env.NOTION_WEBHOOK_VERIFICATION_TOKEN;
  if (!verificationToken) {
    return NextResponse.json({ error: "NOTION_WEBHOOK_VERIFICATION_TOKEN n'est pas configuré." }, { status: 503 });
  }
  if (!verifySignature(rawBody, request.headers.get("x-notion-signature"), verificationToken)) {
    return NextResponse.json({ error: "Signature invalide" }, { status: 401 });
  }

  after(async () => {
    try {
      await handleWebhookEvent(body as unknown as NotionWebhookEvent);
    } catch (err) {
      console.error("[Notion webhook]", err);
    }
  });
  return NextResponse.json({ ok: true });
}
