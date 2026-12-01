import { describe, expect, it } from "vitest";
import { isPageUnchanged } from "@/lib/notion/client";
import { numberProperty, titleText, upsertPages } from "@/lib/notion/sync/upsert";
import { createFakeNotion } from "./helpers/fake-notion";

interface Row {
  id: number;
  name: string;
  tags: string[];
}

/* eslint-disable @typescript-eslint/no-explicit-any */
function sync(fake: ReturnType<typeof createFakeNotion>, items: Row[]) {
  return upsertPages<Row>({
    notion: fake.notion,
    dbId: "db",
    items,
    delayMs: 0,
    existingKey: (page) => numberProperty(page, "App ID")?.toString(),
    keyOf: (row) => String(row.id),
    build: (row) => ({
      properties: {
        Nom: titleText(row.name),
        "App ID": { number: row.id },
        Tags: { multi_select: row.tags.map((name) => ({ name })) },
      } as any,
    }),
  });
}

describe("upsertPages", () => {
  it("creates one row per key, without overwriting another row", async () => {
    const fake = createFakeNotion();
    await sync(fake, [
      { id: 1, name: "Cartes", tags: [] },
      { id: 2, name: "Cartes", tags: [] },
    ]);
    expect(fake.counts.create).toBe(2);
    expect(fake.pages).toHaveLength(2);
  });

  it("writes nothing when a second sync finds the same data", async () => {
    const fake = createFakeNotion();
    const rows = [{ id: 1, name: "Hades", tags: ["Action", "Roguelike"] }];
    await sync(fake, rows);
    await sync(fake, rows);
    expect(fake.counts).toMatchObject({ create: 1, update: 0 });
  });

  it("updates only the row whose content changed", async () => {
    const fake = createFakeNotion();
    await sync(fake, [
      { id: 1, name: "Hades", tags: [] },
      { id: 2, name: "Celeste", tags: [] },
    ]);
    await sync(fake, [
      { id: 1, name: "Hades", tags: [] },
      { id: 2, name: "Celeste 2", tags: [] },
    ]);
    expect(fake.counts).toMatchObject({ create: 2, update: 1 });
  });

  it("compares multi-select values as a set, whatever their order", async () => {
    const fake = createFakeNotion();
    await sync(fake, [{ id: 1, name: "Hades", tags: ["Action", "Roguelike"] }]);
    await sync(fake, [{ id: 1, name: "Hades", tags: ["Roguelike", "Action", "Action"] }]);
    expect(fake.counts.update).toBe(0);
  });

  it("does nothing for an empty list", async () => {
    const fake = createFakeNotion();
    expect(await sync(fake, [])).toBe(0);
    expect(fake.counts).toMatchObject({ create: 0, update: 0 });
  });
});

describe("isPageUnchanged", () => {
  const page = {
    properties: { Prix: { type: "number", number: 17.99 }, "Date de sortie": { type: "date", date: null } },
    cover: null,
  } as never;

  it("is true when every value is already there", () => {
    expect(isPageUnchanged(page, { Prix: { number: 17.99 }, "Date de sortie": { date: null } })).toBe(true);
  });

  it("is false when a value differs or the column is missing", () => {
    expect(isPageUnchanged(page, { Prix: { number: 0 } })).toBe(false);
    expect(isPageUnchanged(page, { Remise: { number: 0 } })).toBe(false);
  });
});
