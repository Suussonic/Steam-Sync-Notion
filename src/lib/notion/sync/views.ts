/**
 * Notion views of the wishlist that act as release reminders. The Notion API cannot set a reminder
 * on a date, so the wishlist gets two filtered views instead: upcoming releases, and those within
 * the next 30 days. The "Jours avant sortie" column carries the countdown shown in them.
 */

import type { Client } from "@notionhq/client";
import { notionRetry } from "@/lib/notion/client";
import { syncLog } from "@/lib/infra/logger";

const RELEASE_COLUMN = "Sortie prévue";

/* eslint-disable @typescript-eslint/no-explicit-any */
export const RELEASE_VIEWS: ReadonlyArray<{ name: string; filter: any }> = [
  {
    name: "Sorties à venir",
    filter: { property: RELEASE_COLUMN, date: { is_not_empty: true } },
  },
  {
    name: "Sorties dans les 30 jours",
    // A date filter takes one operator: each bound has its own condition
    filter: {
      and: [
        { property: RELEASE_COLUMN, date: { on_or_after: "today" } },
        { property: RELEASE_COLUMN, date: { on_or_before: "one_month_from_now" } },
      ],
    },
  },
];

/**
 * Creates the release views the database does not have yet. A view the user renamed or deleted is
 * created again, which is why the option can be turned off. Failures are logged and never stop a
 * sync: the views are a convenience.
 */
export async function ensureReleaseViews(notion: Client, dataSourceId: string): Promise<number> {
  try {
    const dataSource = (await notionRetry(() => notion.dataSources.retrieve({ data_source_id: dataSourceId }))) as any;
    const databaseId: string | undefined = dataSource.parent?.database_id;
    if (!databaseId) return 0;

    const listed = (await notionRetry(() => notion.views.list({ database_id: databaseId }))) as any;
    const names = new Set<string>();
    for (const { id } of listed.results as Array<{ id: string }>) {
      const view = (await notionRetry(() => notion.views.retrieve({ view_id: id }))) as any;
      names.add(view.name);
    }

    let created = 0;
    for (const { name, filter } of RELEASE_VIEWS) {
      if (names.has(name)) continue;
      await notionRetry(
        () =>
          notion.views.create({
            database_id: databaseId,
            data_source_id: dataSourceId,
            name,
            type: "table",
            filter,
            sorts: [{ property: RELEASE_COLUMN, direction: "ascending" }],
          } as any),
        { write: true }
      );
      created++;
    }
    return created;
  } catch (err) {
    syncLog(`[WARN] vues des sorties à venir : ${String(err)}`);
    return 0;
  }
}
