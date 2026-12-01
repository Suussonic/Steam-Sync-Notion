import { createHmac } from "crypto";
import { describe, expect, it, vi } from "vitest";
import type { PageObjectResponse } from "@notionhq/client/build/src/api-endpoints";
import { verifySignature } from "@/lib/notion/webhook/handler";
import { createFakeNotion } from "./helpers/fake-notion";

const runCommand = vi.fn();
vi.mock("@/lib/steam/commands", () => ({ runCommand: (...args: unknown[]) => runCommand(...args) }));
vi.mock("@/lib/infra/logger", () => ({ syncLog: vi.fn() }));

const sign = (body: string, token: string) => `sha256=${createHmac("sha256", token).update(body).digest("hex")}`;

describe("verifySignature", () => {
  const body = '{"type":"page.created"}';
  const token = "secret_verification_token";

  it("accepts the signature of the exact body", () => {
    expect(verifySignature(body, sign(body, token), token)).toBe(true);
  });

  it("refuses a missing, wrong or tampered signature", () => {
    expect(verifySignature(body, null, token)).toBe(false);
    expect(verifySignature(body, sign(body, "another token"), token)).toBe(false);
    expect(verifySignature(`${body} `, sign(body, token), token)).toBe(false);
    expect(verifySignature(body, "sha256=short", token)).toBe(false);
  });
});

/* eslint-disable @typescript-eslint/no-explicit-any */
function commandRow(id: string, command: string): PageObjectResponse {
  return {
    object: "page",
    id,
    in_trash: false,
    last_edited_time: "2026-01-01T00:00:00.000Z",
    properties: {
      Commande: { type: "rich_text", rich_text: [{ plain_text: command }] },
      Statut: { type: "select", select: null },
    },
  } as any;
}

describe("runNotionCommands", () => {
  it("keeps going when one command fails, and counts each outcome", async () => {
    const { runNotionCommands } = await import("@/lib/notion/commands/database");
    const fake = createFakeNotion();
    fake.pages.push(
      commandRow("p1", "gameid:1 header"),
      commandRow("p2", "gameid:2 header"),
      commandRow("p3", "gameid:3 header")
    );

    runCommand
      .mockResolvedValueOnce({ ok: true, command: "1", kind: "text", title: "OK", text: "bonjour" })
      .mockRejectedValueOnce(new Error("Steam down"))
      .mockResolvedValueOnce({ ok: false, command: "3", kind: "error", title: "Erreur", error: "Jeu introuvable" });

    const result = await runNotionCommands(fake.notion, "db", { steamId: "1" });

    expect(runCommand).toHaveBeenCalledTimes(3);
    expect(result).toEqual({ executed: 1, failed: 2 });
  });
});
