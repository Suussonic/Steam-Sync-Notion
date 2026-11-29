/**
 * Community items (trading cards, backgrounds, emoticons, frames...):
 *  - the global "Objets de Communauté Steam" database,
 *  - image blocks on each game page,
 *  - the optional per-game inline database.
 */

import type { Client } from "@notionhq/client";
import type { BlockObjectRequest, PageObjectResponse } from "@notionhq/client/build/src/api-endpoints";
import { COMMUNITY_ITEM_TYPE_LABEL, getStorePage, type CommunityItem } from "@/lib/steam/api";
import { batchProcess, fetchAllDatabasePages, isPageUnchanged, notionRetry } from "@/lib/notion/client";
import { findOrCreateInlineDatabase } from "@/lib/notion/sync/scaffold";
import { numberProperty } from "@/lib/notion/sync/upsert";

// ─── Global database ──────────────────────────────────────────────────────────

export async function syncCommunityItems(
  notion: Client,
  dbId: string,
  communityMap: Map<number, CommunityItem[]>,
  gameNameMap: Map<number, string>,
  onProgress: (msg: string) => void
): Promise<number> {
  const allItems: Array<CommunityItem & { appId: number; gameName: string }> = [];
  for (const [appId, items] of communityMap) {
    const gameName = gameNameMap.get(appId) ?? `App ${appId}`;
    for (const item of items) allItems.push({ ...item, appId, gameName });
  }
  if (allItems.length === 0) return 0;

  // Rows are keyed by game, kind and name: a card and its foil version share a name
  const itemKey = (appId: number, type: string, name: string) => `${appId}::${type}::${name}`;
  const existingByKey = new Map<string, PageObjectResponse>();
  for (const page of await fetchAllDatabasePages(notion, dbId)) {
    const nameProp = page.properties["Nom"];
    const typeProp = page.properties["Type"];
    const appId = numberProperty(page, "App ID") ?? 0;
    const name = nameProp?.type === "title" ? nameProp.title.map((t) => t.plain_text).join("") : "";
    const type = typeProp?.type === "select" ? (typeProp.select?.name ?? "") : "";
    if (appId && name) existingByKey.set(itemKey(appId, type, name), page);
  }

  let synced = 0;
  await batchProcess(allItems, 5, 1200, async (item) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const properties: Record<string, any> = {
      Nom: { title: [{ text: { content: item.name } }] },
      Jeu: { rich_text: [{ text: { content: item.gameName } }] },
      Type: { select: { name: COMMUNITY_ITEM_TYPE_LABEL[item.type] } },
      "Image (URL)": { url: item.image_url },
      "Lien Marché": { url: item.market_url },
      "App ID": { number: item.appId },
      "Page Jeu": { url: getStorePage(item.appId) },
    };
    const cover = { type: "external" as const, external: { url: item.image_url } };

    const existingPage = existingByKey.get(itemKey(item.appId, COMMUNITY_ITEM_TYPE_LABEL[item.type], item.name));
    if (existingPage) {
      if (isPageUnchanged(existingPage, properties, item.image_url)) {
        synced++;
        return false;
      }
      await notionRetry(() => notion.pages.update({ page_id: existingPage.id, properties, cover }));
    } else {
      await notionRetry(
        () =>
          notion.pages.create({
            parent: { type: "data_source_id", data_source_id: dbId },
            cover,
            icon: cover,
            properties,
          }),
        { write: true }
      );
    }
    synced++;
    if (synced % 50 === 0) onProgress(`${synced}/${allItems.length} objets de communauté synchronisés...`);
  });

  onProgress(`${synced} objets de communauté synchronisés.`);
  return synced;
}

// ─── Image blocks on game pages ───────────────────────────────────────────────

const COMMUNITY_TYPE_ORDER = [
  "card", "foil_card", "background", "emoticon", "booster",
  "profile_modifier", "avatar_frame", "chat_sticker", "mini_background", "animated_avatar",
] as const;

const heading = (content: string): BlockObjectRequest => ({
  type: "heading_3",
  heading_3: { rich_text: [{ type: "text", text: { content } }], color: "default", is_toggleable: false },
});

/** One heading per item kind, then every item as an image captioned with a link to its listing. */
export function buildCommunityItemBlocks(items: CommunityItem[]): BlockObjectRequest[] {
  if (items.length === 0) return [];

  const byType = new Map<string, CommunityItem[]>();
  for (const item of items) byType.set(item.type, [...(byType.get(item.type) ?? []), item]);

  const blocks: BlockObjectRequest[] = [heading(`Objets de Communauté (${items.length})`)];
  for (const type of COMMUNITY_TYPE_ORDER) {
    const typeItems = byType.get(type);
    if (!typeItems?.length) continue;

    blocks.push(heading(`${COMMUNITY_ITEM_TYPE_LABEL[type]} (${typeItems.length})`));
    for (const item of typeItems) {
      blocks.push({
        type: "image",
        image: {
          type: "external",
          external: { url: item.image_url },
          caption: [{ type: "text", text: { content: item.name, link: { url: item.market_url } } }],
        },
      });
    }
  }
  return blocks;
}

// ─── Optional per-game inline database ────────────────────────────────────────

function buildCommunityItemInlineDbSchema() {
  return {
    Nom: { title: {} },
    Type: { select: { options: Object.values(COMMUNITY_ITEM_TYPE_LABEL).map((name) => ({ name })) } },
    "Lien Marché": { url: {} },
    "Image (URL)": { url: {} },
    classid: { rich_text: {} },
  };
}

/**
 * Creates or updates the inline "Objets de Communauté" database of a game page.
 * Upserts rows keyed by class id and never deletes. Returns the data source id.
 */
export async function syncGameCommunityDatabase(
  notion: Client,
  gamePageId: string,
  items: CommunityItem[],
  existingDbId?: string
): Promise<string> {
  const dbId = await findOrCreateInlineDatabase(
    notion, gamePageId, existingDbId, "Objets de Communauté", buildCommunityItemInlineDbSchema()
  );

  const existingByClassId = new Map<string, PageObjectResponse>();
  for (const page of await fetchAllDatabasePages(notion, dbId)) {
    const prop = page.properties["classid"];
    if (prop?.type === "rich_text" && prop.rich_text.length > 0) {
      existingByClassId.set(prop.rich_text[0].plain_text, page);
    }
  }

  await batchProcess(items, 3, 600, async (item) => {
    const properties = {
      Nom: { title: [{ text: { content: item.name } }] },
      Type: { select: { name: COMMUNITY_ITEM_TYPE_LABEL[item.type] } },
      "Lien Marché": { url: item.market_url },
      "Image (URL)": { url: item.image_url },
      classid: { rich_text: [{ text: { content: item.classid } }] },
    };
    const cover = { type: "external" as const, external: { url: item.image_url } };

    const existingPage = existingByClassId.get(item.classid);
    if (existingPage) {
      if (isPageUnchanged(existingPage, properties, item.image_url)) return false;
      await notionRetry(() => notion.pages.update({ page_id: existingPage.id, properties, cover }));
    } else {
      await notionRetry(
        () => notion.pages.create({ parent: { type: "data_source_id", data_source_id: dbId }, properties, cover }),
        { write: true }
      );
    }
  });

  return dbId;
}
