/**
 * Page and database scaffolding: finds the objects created by a previous sync or creates them.
 */

import type { Client } from "@notionhq/client";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { CreatePageParameters, PageObjectResponse } from "@notionhq/client/build/src/api-endpoints";
import { notionRetry } from "@/lib/notion/client";
import { RENAMED_PROPERTIES } from "@/lib/notion/sync/schemas";
import { syncLog } from "@/lib/infra/logger";

export const MAIN_PAGE_TITLE = "Steam Sync Notion";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Schema = Record<string, any>;

/**
 * Resolves a stored id to a live data source id. The id may be a data source id (current
 * format) or a database container id (older syncs); trashed or unknown ids give undefined.
 */
export async function resolveDataSourceId(notion: Client, id: string | undefined): Promise<string | undefined> {
  if (!id) return undefined;
  try {
    const ds = (await notionRetry(() => notion.dataSources.retrieve({ data_source_id: id }))) as any;
    return ds.in_trash ? undefined : (ds.id as string);
  } catch {
    // Not a data source id — try it as a database container id below
  }
  try {
    const db = (await notionRetry(() => notion.databases.retrieve({ database_id: id }))) as any;
    return db.in_trash ? undefined : (db.data_sources?.[0]?.id as string | undefined);
  } catch {
    return undefined;
  }
}

async function createDatabase(
  notion: Client,
  parentPageId: string,
  title: string,
  properties: Schema,
  inline: boolean
): Promise<{ dataSourceId: string; created: boolean }> {
  const db = await notionRetry(
    () =>
      notion.databases.create({
        parent: { type: "page_id", page_id: parentPageId },
        title: [{ type: "text", text: { content: title } }],
        ...(inline ? { is_inline: true } : {}),
        initial_data_source: { properties } as any,
      }),
    { write: true }
  );
  const dataSourceId: string | undefined = (db as any).data_sources?.[0]?.id;
  if (dataSourceId) return { dataSourceId, created: true };

  // initial_data_source was ignored — create the data source explicitly
  const ds = await notionRetry(
    () =>
      notion.dataSources.create({
        parent: { type: "database_id", database_id: db.id } as any,
        title: [{ type: "text", text: { content: title } }],
        properties: properties as any,
      }),
    { write: true }
  );
  return { dataSourceId: ds.id, created: true };
}

/** Top-level database under the main page: reuse the stored one, a same-titled one, or create it. */
export async function findOrCreateDatabase(
  notion: Client,
  parentPageId: string,
  existingId: string | undefined,
  title: string,
  properties: Schema
): Promise<string> {
  const known = await resolveDataSourceId(notion, existingId);
  if (known) {
    await addMissingDatabaseProperties(notion, known, properties);
    return known;
  }

  // A previous run may have created it before its id was saved
  const search = await notionRetry(() =>
    notion.search({ query: title, filter: { property: "object", value: "data_source" } })
  );
  for (const result of search.results) {
    const ds = result as any;
    if (result.object !== "data_source" || ds.in_trash) continue;
    const name: string = (ds.title ?? []).map((t: { plain_text: string }) => t.plain_text).join("");
    if (ds.database_parent?.page_id === parentPageId && name.includes(title)) {
      await addMissingDatabaseProperties(notion, ds.id, properties);
      return ds.id;
    }
  }

  const { dataSourceId } = await createDatabase(notion, parentPageId, title, properties, false);
  await addMissingDatabaseProperties(notion, dataSourceId, properties);
  return dataSourceId;
}

/** Inline database inside a page (per-game tables): reuse the stored one or create it. */
export async function findOrCreateInlineDatabase(
  notion: Client,
  pageId: string,
  existingId: string | undefined,
  title: string,
  properties: Schema
): Promise<string> {
  const known = await resolveDataSourceId(notion, existingId);
  if (known) {
    await addMissingDatabaseProperties(notion, known, properties);
    return known;
  }
  return (await createDatabase(notion, pageId, title, properties, true)).dataSourceId;
}

function pageTitle(page: PageObjectResponse): string {
  const titleProp = Object.values(page.properties).find((prop) => prop.type === "title");
  return titleProp?.type === "title" ? titleProp.title.map((t) => t.plain_text).join("") : "";
}

async function uploadProjectIcon(notion: Client) {
  const contents = await readFile(join(process.cwd(), "public", "notion-icon.png"));
  const upload = await notionRetry(
    () => notion.fileUploads.create({ mode: "single_part", filename: "notion-icon.png", content_type: "image/png" }),
    { write: true }
  );
  const sent = await notionRetry(
    () => notion.fileUploads.send({
      file_upload_id: upload.id,
      file: { filename: "notion-icon.png", data: new Blob([new Uint8Array(contents)], { type: "image/png" }) },
    }),
    { write: true }
  );
  if (sent.status !== "uploaded") {
    throw new Error(`Envoi de l'icône du projet à Notion incomplet : ${sent.status}`);
  }
  return { type: "file_upload" as const, file_upload: { id: upload.id } };
}

async function ensureMainPageIcon(notion: Client, page: PageObjectResponse): Promise<{ id: string; url: string }> {
  if (!page.icon) {
    const icon = await uploadProjectIcon(notion);
    await notionRetry(() => notion.pages.update({ page_id: page.id, icon }), { write: true });
  }
  return { id: page.id, url: page.url };
}

/** The "Steam Sync Notion" page: stored id, existing page of that name, or a new one. */
export async function findOrCreateMainPage(
  notion: Client,
  existingId?: string
): Promise<{ id: string; url: string }> {
  if (existingId) {
    let page: PageObjectResponse | undefined;
    try {
      page = (await notionRetry(() => notion.pages.retrieve({ page_id: existingId }))) as PageObjectResponse;
    } catch {
      // Page not found or inaccessible — fall through
    }
    if (page && !page.in_trash) return ensureMainPageIcon(notion, page);
  }

  const search = await notionRetry(() =>
    notion.search({ query: MAIN_PAGE_TITLE, filter: { property: "object", value: "page" } })
  );
  for (const result of search.results) {
    const page = result as PageObjectResponse;
    if (result.object === "page" && !page.in_trash && pageTitle(page).includes(MAIN_PAGE_TITLE)) {
      return ensureMainPageIcon(notion, page);
    }
  }

  const pageParams = {
    parent: { type: "workspace", workspace: true } as any,
    properties: { title: { title: [{ type: "text", text: { content: MAIN_PAGE_TITLE } }] } },
    icon: await uploadProjectIcon(notion),
  } satisfies Omit<CreatePageParameters, "parent"> & { parent: unknown };

  try {
    const page = (await notionRetry(() => notion.pages.create(pageParams as any), { write: true })) as PageObjectResponse;
    return { id: page.id, url: page.url };
  } catch {
    // Not allowed to create at workspace level — use the first page shared with the integration
    const fallback = await notionRetry(() => notion.search({ filter: { property: "object", value: "page" } }));
    const parent = fallback.results.find((r) => r.object === "page" && !(r as PageObjectResponse).in_trash) as
      | PageObjectResponse
      | undefined;
    if (!parent) {
      throw new Error(
        "Aucune page Notion accessible. Lors de la connexion Notion, accordez l'accès à au moins une page ou à l'intégralité de l'espace de travail."
      );
    }
    const page = (await notionRetry(
      () => notion.pages.create({ ...(pageParams as any), parent: { type: "page_id", page_id: parent.id } }),
      { write: true }
    )) as PageObjectResponse;
    return { id: page.id, url: page.url };
  }
}

export async function findOrCreateProfilePage(
  notion: Client,
  parentPageId: string,
  existingId?: string
): Promise<string> {
  if (existingId) {
    try {
      const page = (await notionRetry(() => notion.pages.retrieve({ page_id: existingId }))) as PageObjectResponse;
      if (!page.in_trash) return page.id;
    } catch {
      // fall through
    }
  }
  const page = (await notionRetry(
    () =>
      notion.pages.create({
        parent: { type: "page_id", page_id: parentPageId },
        properties: { title: { title: [{ type: "text", text: { content: "Profil Steam" } }] } },
      }),
    { write: true }
  )) as PageObjectResponse;
  return page.id;
}

/**
 * Adds the properties of `desiredSchema` that an existing data source lacks (schema migration).
 * A data source has exactly one title property: when ours has another name, it is renamed.
 */
export async function addMissingDatabaseProperties(
  notion: Client,
  dataSourceId: string,
  desiredSchema: Schema
): Promise<void> {
  try {
    const ds = await notionRetry(() => notion.dataSources.retrieve({ data_source_id: dataSourceId }));
    const existing = ds.properties as Schema;
    const updates: Schema = {};
    const isTitle = (value: unknown) => typeof value === "object" && value !== null && "title" in value;

    const existingTitleKey = Object.entries(existing).find(([, v]) => v?.type === "title")?.[0];
    const desiredTitleKey = Object.entries(desiredSchema).find(([, v]) => isTitle(v))?.[0];
    const effectiveKeys = new Set(Object.keys(existing));

    if (existingTitleKey && desiredTitleKey && existingTitleKey !== desiredTitleKey && !effectiveKeys.has(desiredTitleKey)) {
      updates[existingTitleKey] = { name: desiredTitleKey, type: "title", title: {} };
      effectiveKeys.delete(existingTitleKey);
      effectiveKeys.add(desiredTitleKey);
    }

    for (const [key, value] of Object.entries(desiredSchema)) {
      if (!isTitle(value) && !effectiveKeys.has(key)) {
        updates[key] = value;
        effectiveKeys.add(key);
      }
    }

    // Renamed columns keep their data: rename in place unless the new name already exists
    const legacyNameOf = new Map(Object.entries(RENAMED_PROPERTIES).map(([legacy, current]) => [current, legacy]));
    for (const [key, value] of Object.entries(desiredSchema)) {
      const legacy = legacyNameOf.get(key);
      if (!legacy || !existing[legacy] || existing[key] || isTitle(value)) continue;
      delete updates[key];
      updates[legacy] = { name: key };
    }

    // A price column follows the currency of the configured country
    for (const [key, value] of Object.entries(desiredSchema)) {
      const format: string | undefined = value?.number?.format;
      if (!format || format === "number") continue;
      const current = existing[key] ?? existing[legacyNameOf.get(key) ?? ""];
      if (current?.type !== "number" || current.number?.format === format) continue;
      const target = existing[key] ? key : legacyNameOf.get(key)!;
      updates[target] = { ...updates[target], number: { format } };
    }

    if (Object.keys(updates).length > 0) {
      await notionRetry(() => notion.dataSources.update({ data_source_id: dataSourceId, properties: updates as any }));
    }
  } catch (err) {
    // Non-critical: the sync continues with the properties that exist
    syncLog(`[WARN] addMissingDatabaseProperties(${dataSourceId}): ${(err as Error)?.message ?? err}`);
  }
}
