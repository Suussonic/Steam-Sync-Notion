/**
 * Wishlist: the "Liste de souhaits" database.
 */

import type { Client } from "@notionhq/client";
import {
  getGameCapsuleImageUrl,
  getGameHeaderImageUrl,
  getGameHeroImageUrl,
  getStorePage,
  type AppDetails,
  type WishlistItem,
} from "@/lib/steam/api";
import { categoryNames, releaseDateProperties } from "@/lib/notion/sync/format";
import { priceProperties, storeItemProperties, type StoreExtras } from "@/lib/notion/sync/item-properties";
import { isoDate, numberProperty, richText, titleText, upsertPages } from "@/lib/notion/sync/upsert";

/* eslint-disable @typescript-eslint/no-explicit-any */
function storeProperties(store: AppDetails | undefined, appId: number): Record<string, any> {
  if (!store) {
    return {
      "Header (URL)": { url: getGameHeaderImageUrl(appId) },
      "Capsule (URL)": { url: getGameCapsuleImageUrl(appId) },
    };
  }

  const props: Record<string, any> = {
    Gratuit: { checkbox: store.is_free },
    ...priceProperties(store),
    "Header (URL)": { url: store.header_image ?? getGameHeaderImageUrl(appId) },
    "Capsule (URL)": { url: store.capsule_image ?? getGameCapsuleImageUrl(appId) },
  };

  if (store.genres?.length) props["Genres"] = { multi_select: store.genres.map((g) => ({ name: g.description })) };
  if (store.categories?.length) {
    const names = categoryNames(store.categories);
    if (names.length > 0) props["Catégories"] = { multi_select: names.map((name) => ({ name })) };
    const gamepad = store.categories.some((c) => c.id === 28) ? "Complet" : store.categories.some((c) => c.id === 18) ? "Partiel" : "Aucun";
    props["Support manette"] = { select: { name: gamepad } };
  }
  if (store.developers?.length) props["Développeur"] = richText(store.developers.join(", "));
  if (store.publishers?.length) props["Éditeur"] = richText(store.publishers.join(", "));
  if (store.short_description) props["Description"] = richText(store.short_description);

  Object.assign(props, releaseDateProperties(store.release_date));
  if (store.platforms) {
    const platforms = [store.platforms.windows && "Windows", store.platforms.mac && "Mac", store.platforms.linux && "Linux"].filter(Boolean);
    if (platforms.length > 0) props["Plateformes"] = { multi_select: platforms.map((name) => ({ name })) };
  }

  if (store.metacritic?.score) props["Metacritic"] = { number: store.metacritic.score };
  if (store.recommendations?.total) props["Recommandations"] = { number: store.recommendations.total };
  if (store.achievements?.total) props["Total succès"] = { number: store.achievements.total };
  if (store.dlc?.length) props["Nombre de DLC"] = { number: store.dlc.length };
  if (Number(store.required_age ?? 0) > 0) props["Âge requis"] = { number: Number(store.required_age) };
  if (store.website) props["Site web"] = { url: store.website };
  return props;
}

export async function syncWishlist(
  notion: Client,
  dbId: string,
  wishlist: WishlistItem[],
  storeDetailsMap: Map<number, AppDetails>,
  extras: StoreExtras,
  onProgress: (msg: string) => void
): Promise<number> {
  const synced = await upsertPages({
    notion,
    dbId,
    items: wishlist,
    existingKey: (page) => {
      const appId = numberProperty(page, "App ID");
      return appId === undefined ? undefined : String(appId);
    },
    keyOf: (item) => String(item.appid),
    build: (item) => {
      const store = storeDetailsMap.get(item.appid);
      const added = isoDate(item.added);
      return {
        properties: {
          Jeu: titleText(store?.name ?? `App ${item.appid}`),
          "App ID": { number: item.appid },
          "Page Steam": { url: getStorePage(item.appid) },
          Priorité: { number: item.priority },
          ...(added ? { "Date d'ajout": { date: { start: added } } } : {}),
          ...storeProperties(store, item.appid),
          ...storeItemProperties(extras.items.get(item.appid), extras),
        },
        cover: store?.header_image ?? getGameHeroImageUrl(item.appid),
        icon: getGameHeaderImageUrl(item.appid),
      };
    },
  });

  onProgress(`${synced} jeux dans la liste de souhaits synchronisés.`);
  return synced;
}
