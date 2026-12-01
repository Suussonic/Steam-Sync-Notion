import { describe, expect, it, vi } from "vitest";
import { RELEASE_VIEWS, ensureReleaseViews } from "@/lib/notion/sync/views";

vi.mock("@/lib/infra/logger", () => ({ syncLog: vi.fn() }));

/* eslint-disable @typescript-eslint/no-explicit-any */
/** A Notion with one database whose views are known by name. */
function notionWithViews(existing: string[] = []) {
  const views = existing.map((name, i) => ({ id: `view-${i}`, name }));
  const created: any[] = [];
  const notion = {
    dataSources: { retrieve: vi.fn(async () => ({ parent: { type: "database_id", database_id: "db-1" } })) },
    views: {
      list: vi.fn(async () => ({ results: views.map(({ id }) => ({ object: "view", id })) })),
      retrieve: vi.fn(async ({ view_id }: any) => views.find((v) => v.id === view_id)),
      create: vi.fn(async (args: any) => {
        created.push(args);
        return { id: `new-${created.length}`, name: args.name };
      }),
    },
  };
  return { notion: notion as never, mocks: notion, created };
}

describe("ensureReleaseViews", () => {
  it("creates both views on a database that has only its default view", async () => {
    const { notion, created } = notionWithViews(["Default view"]);
    expect(await ensureReleaseViews(notion, "ds-1")).toBe(2);
    expect(created.map((v) => v.name)).toEqual(RELEASE_VIEWS.map((v) => v.name));
  });

  it("points each view at the wishlist, sorted by release date, as a table", async () => {
    const { notion, created } = notionWithViews();
    await ensureReleaseViews(notion, "ds-1");
    for (const view of created) {
      expect(view).toMatchObject({
        database_id: "db-1",
        data_source_id: "ds-1",
        type: "table",
        sorts: [{ property: "Sortie prévue", direction: "ascending" }],
      });
    }
  });

  it("filters on the release column: any date, then the next 30 days with one operator per bound", () => {
    const [upcoming, soon] = RELEASE_VIEWS;
    expect(upcoming.filter).toEqual({ property: "Sortie prévue", date: { is_not_empty: true } });
    expect(soon.filter.and).toEqual([
      { property: "Sortie prévue", date: { on_or_after: "today" } },
      { property: "Sortie prévue", date: { on_or_before: "one_month_from_now" } },
    ]);
  });

  it("creates only the view that is missing", async () => {
    const { notion, created } = notionWithViews(["Sorties à venir"]);
    expect(await ensureReleaseViews(notion, "ds-1")).toBe(1);
    expect(created.map((v) => v.name)).toEqual(["Sorties dans les 30 jours"]);
  });

  it("creates nothing when both views exist, so a sync does not pile them up", async () => {
    const { notion, created } = notionWithViews(["Sorties à venir", "Sorties dans les 30 jours", "Autre"]);
    expect(await ensureReleaseViews(notion, "ds-1")).toBe(0);
    expect(created).toHaveLength(0);
  });

  it("never fails the sync when Notion refuses", async () => {
    const { notion, mocks } = notionWithViews();
    mocks.views.list.mockRejectedValue(Object.assign(new Error("restricted"), { status: 403 }));
    await expect(ensureReleaseViews(notion, "ds-1")).resolves.toBe(0);
  });

  it("does nothing for a data source without a parent database", async () => {
    const { notion, mocks } = notionWithViews();
    mocks.dataSources.retrieve.mockResolvedValue({ parent: { type: "workspace" } } as never);
    expect(await ensureReleaseViews(notion, "ds-1")).toBe(0);
    expect(mocks.views.create).not.toHaveBeenCalled();
  });
});
