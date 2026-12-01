import { describe, expect, it } from "vitest";
import { removeLegacyDlcList } from "@/lib/notion/sync/game-page";
import { createFakeNotion } from "./helpers/fake-notion";

/* eslint-disable @typescript-eslint/no-explicit-any */
const heading = (text: string) => ({ type: "heading_3", heading_3: { rich_text: [{ plain_text: text }] } });
const paragraph = (text: string) => ({ type: "paragraph", paragraph: { rich_text: [{ plain_text: text }] } });
const bullet = (text: string, href?: string) => ({
  type: "bulleted_list_item",
  bulleted_list_item: { rich_text: [{ plain_text: text, href }] },
});

function page(blocks: any[]) {
  const fake = createFakeNotion();
  fake.blocks.set(
    "page",
    blocks.map((block, i) => ({ id: `b${i}`, ...block }))
  );
  return fake;
}

const remaining = (fake: ReturnType<typeof createFakeNotion>) => fake.blocks.get("page")!.map((b: any) => b.id);

describe("removeLegacyDlcList", () => {
  it("removes the old heading and its Store bullets, and nothing else", async () => {
    const fake = page([
      paragraph("Mes notes personnelles"),
      heading("Galerie"),
      heading("DLC (0 possédés / 2 au total)"),
      bullet("Pack 1", "https://store.steampowered.com/app/1"),
      bullet("Pack 2", "https://store.steampowered.com/app/2"),
      paragraph("Suite de mes notes"),
    ]);
    expect(await removeLegacyDlcList(fake.notion, "page")).toBe(true);
    expect(remaining(fake)).toEqual(["b0", "b1", "b5"]);
  });

  it("stops at the first bullet that is not a Store link", async () => {
    const fake = page([
      heading("DLC (1 possédé / 3 au total)"),
      bullet("Pack 1", "https://store.steampowered.com/app/1"),
      bullet("Ma liste a moi"),
      bullet("Pack 3", "https://store.steampowered.com/app/3"),
    ]);
    await removeLegacyDlcList(fake.notion, "page");
    expect(remaining(fake)).toEqual(["b2", "b3"]);
  });

  it("leaves a heading that only looks similar", async () => {
    const fake = page([heading("DLC que je veux"), bullet("Pack", "https://store.steampowered.com/app/1")]);
    expect(await removeLegacyDlcList(fake.notion, "page")).toBe(false);
    expect(fake.counts.remove).toBe(0);
  });
});
