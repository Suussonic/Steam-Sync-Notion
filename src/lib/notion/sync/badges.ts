/**
 * Badges: the "Badges Steam" database, with the trading cards of each game badge embedded in its page.
 */

import type { Client } from "@notionhq/client";
import type { BlockObjectRequest, PageObjectResponse } from "@notionhq/client/build/src/api-endpoints";
import {
  getBadgeAssetInfoBatch,
  getBadgeIconCdnUrl,
  getEconomyImageUrl,
  getGameHeaderImageUrl,
  getGameIconUrl,
  getStorePage,
  getTradingCardsForApp,
  type BadgeAssetInfo,
  type InventoryItem,
  type PlayerBadge,
  type TradingCard,
} from "@/lib/steam/api";
import { urlExists } from "@/lib/steam/images";
import { mapLimit } from "@/lib/infra/http";
import { batchProcess, fetchAllDatabasePages, isPageUnchanged, notionRetry } from "@/lib/notion/client";
import { checkboxProperty, isoDate, numberProperty, titleText } from "@/lib/notion/sync/upsert";

const badgeKey = (badgeId: number, appId: number, level: number, foil: boolean) =>
  `${badgeId}:${appId}:${level}:${foil ? 1 : 0}`;

/** Trading cards of the inventory, as market names per game (cards carry a Game_<appid> tag and class 2). */
function ownedCardsByApp(inventory: InventoryItem[]): Map<number, Set<string>> {
  const owned = new Map<number, Set<string>>();
  for (const item of inventory) {
    const gameTag = item.tags?.find((t) => t.category === "Game");
    const isCard = item.tags?.some((t) => t.category === "item_class" && t.internal_name === "item_class_2");
    const appId = gameTag?.internal_name.match(/^Game_(\d+)$/)?.[1];
    if (!isCard || !appId) continue;
    const key = parseInt(appId, 10);
    owned.set(key, (owned.get(key) ?? new Set<string>()).add(item.market_name));
  }
  return owned;
}

/** Heading plus one image per card, captioned as owned or missing. */
function buildBadgeCardBlocks(cards: TradingCard[], ownedNames: Set<string>): BlockObjectRequest[] {
  const ownedCount = cards.filter((c) => ownedNames.has(c.name)).length;
  const blocks: BlockObjectRequest[] = [
    {
      type: "heading_3",
      heading_3: {
        rich_text: [{ type: "text", text: { content: `Cartes — ${ownedCount}/${cards.length} possédées` } }],
        color: "default",
        is_toggleable: false,
      },
    },
  ];

  for (const card of cards) {
    const owned = ownedNames.has(card.name);
    blocks.push({
      type: "image",
      image: {
        type: "external",
        external: { url: getEconomyImageUrl(card.icon_url) },
        caption: [
          {
            type: "text",
            text: { content: `${owned ? "Possédée" : "Manquante"} : ${card.name}` },
            annotations: { bold: owned, color: owned ? "green" : "red" },
          },
        ],
      },
    });
  }
  return blocks;
}

export async function syncBadges(
  notion: Client,
  dbId: string,
  badges: PlayerBadge[],
  gameNameMap: Map<number, string>,
  gameIconMap: Map<number, string>,
  inventoryItems: InventoryItem[],
  steamId: string,
  onProgress: (msg: string) => void
): Promise<number> {
  // Real names and icons from the Steam Economy API
  const itemIds = badges.map((b) => b.communityitemid).filter((id): id is string => !!id);
  onProgress(`Récupération des icônes Steam pour ${itemIds.length} badges...`);
  const assetInfo: Map<string, BadgeAssetInfo> = itemIds.length > 0 ? await getBadgeAssetInfoBatch(itemIds) : new Map();

  // Trading cards of every game badge
  const gameAppIds = [...new Set(badges.filter((b) => (b.appid ?? 0) > 0).map((b) => b.appid!))];
  const cardsByApp = new Map<number, TradingCard[]>();
  if (gameAppIds.length > 0) {
    onProgress(`Récupération des cartes pour ${gameAppIds.length} jeux...`);
    const results = await mapLimit(gameAppIds, 3, (appId) => getTradingCardsForApp(appId, steamId));
    gameAppIds.forEach((appId, i) => results[i].length > 0 && cardsByApp.set(appId, results[i]));
    onProgress(`Cartes récupérées pour ${cardsByApp.size} jeux.`);
  }
  const ownedCards = ownedCardsByApp(inventoryItems);

  // Existing rows. A game badge has the same badge id and level for every game, and a game can
  // have a normal and a foil badge: the key therefore includes the game and the foil flag.
  const existingByKey = new Map<string, { page: PageObjectResponse; hasCards: boolean }>();
  for (const page of await fetchAllDatabasePages(notion, dbId)) {
    const key = badgeKey(
      numberProperty(page, "Badge ID") ?? 0,
      numberProperty(page, "App ID") ?? 0,
      numberProperty(page, "Niveau") ?? 0,
      checkboxProperty(page, "Foil")
    );
    existingByKey.set(key, { page, hasCards: checkboxProperty(page, "Cartes ajoutées") });
  }

  let synced = 0;
  await batchProcess(badges, 5, 1000, async (badge) => {
    const appId = badge.appid ?? 0;
    const isGameBadge = appId > 0;
    const info = badge.communityitemid ? assetInfo.get(badge.communityitemid) : undefined;

    const name =
      info?.name ??
      (isGameBadge
        ? `${gameNameMap.get(appId) ?? `App ${appId}`} — Badge niveau ${badge.level}`
        : `Badge #${badge.badgeid} (Niveau ${badge.level})`);

    // Icon: economy image, else the game icon, else a verified system badge image
    let imageUrl: string | null = null;
    const iconHash = info?.icon_url || info?.icon_url_large;
    if (iconHash) {
      imageUrl = getBadgeIconCdnUrl(iconHash);
    } else if (isGameBadge) {
      const gameIcon = gameIconMap.get(appId);
      imageUrl = gameIcon ? getGameIconUrl(appId, gameIcon) : null;
    } else {
      const candidate = `https://cdn.cloudflare.steamstatic.com/steamcommunity/public/images/badges/${badge.badgeid}/${badge.level}.png`;
      imageUrl = (await urlExists(candidate)) ? candidate : null;
    }
    const coverUrl = isGameBadge ? getGameHeaderImageUrl(appId) : imageUrl;
    const completion = isoDate(badge.completion_time);

    const cards = isGameBadge ? (cardsByApp.get(appId) ?? []) : [];
    const cardBlocks = cards.length > 0 ? buildBadgeCardBlocks(cards, ownedCards.get(appId) ?? new Set()) : [];

    const isFoil = (badge.border_color ?? 0) > 0;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const properties: Record<string, any> = {
      Badge: titleText(name),
      "Badge ID": { number: badge.badgeid },
      Niveau: { number: badge.level },
      XP: { number: badge.xp },
      Rareté: { number: badge.scarcity },
      Débloqué: { checkbox: true }, // GetBadges only returns earned badges
      Foil: { checkbox: isFoil },
      Type: { select: { name: isGameBadge ? "Jeu" : "Système" } },
      ...(isGameBadge ? { "App ID": { number: appId }, "Page Steam": { url: getStorePage(appId) } } : {}),
      ...(completion ? { Date: { date: { start: completion } } } : {}),
      ...(imageUrl ? { "Image (URL)": { url: imageUrl } } : {}),
    };
    const images = {
      ...(coverUrl ? { cover: { type: "external" as const, external: { url: coverUrl } } } : {}),
      ...(imageUrl ? { icon: { type: "external" as const, external: { url: imageUrl } } } : {}),
    };

    const existing = existingByKey.get(badgeKey(badge.badgeid, appId, badge.level, isFoil));
    if (existing) {
      const needsCards = cardBlocks.length > 0 && !existing.hasCards;
      if (!needsCards && isPageUnchanged(existing.page, properties, coverUrl)) {
        synced++;
        return false;
      }
      await notionRetry(() =>
        notion.pages.update({
          page_id: existing.page.id,
          properties: { ...properties, ...(needsCards ? { "Cartes ajoutées": { checkbox: true } } : {}) },
          ...images,
        })
      );
      for (let i = 0; needsCards && i < cardBlocks.length; i += 100) {
        await notionRetry(
          () => notion.blocks.children.append({ block_id: existing.page.id, children: cardBlocks.slice(i, i + 100) }),
          { write: true }
        );
      }
    } else {
      await notionRetry(
        () =>
          notion.pages.create({
            parent: { type: "data_source_id", data_source_id: dbId },
            properties: { ...properties, "Cartes ajoutées": { checkbox: cardBlocks.length > 0 } },
            ...images,
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            children: cardBlocks as any,
          }),
        { write: true }
      );
    }
    synced++;
  });

  onProgress(`${synced} badges synchronisés.`);
  return synced;
}
