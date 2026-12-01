/**
 * Steam Store "IStoreBrowseService/GetItems" client (no API key required).
 *
 * One request returns up to 100 apps — much faster than one appdetails call per
 * game — and exposes the list of image assets that *actually exist* for each app,
 * which avoids broken images in Notion.
 */

import { peekCache, storeCache, HOUR } from "@/lib/infra/cache";
import { fetchJson, mapLimit } from "@/lib/infra/http";
import { DEFAULT_STORE_LOCALE, localeKey, type StoreLocale } from "@/lib/config/store-locale";
import type { AppDetails } from "@/lib/steam/api";

const ASSET_BASE = "https://shared.akamai.steamstatic.com/store_item_assets/";
const ITEMS_URL = "https://api.steampowered.com/IStoreBrowseService/GetItems/v1";
const BATCH_SIZE = 100;
const ITEM_TTL = 12 * HOUR;
/** Most popular tags requested per app; the sync keeps as many as the user configured. */
const TAGS_PER_ITEM = 20;
/** Bump the version whenever the StoreItem shape changes so stale cache files are ignored. */
const itemKey = (locale: StoreLocale, appId: number) => `store-item:v5:${localeKey(locale)}:${appId}`;

export interface StoreItemAssets {
  header?: string;
  capsule?: string;
  smallCapsule?: string;
  hero?: string;
  portrait?: string;
  background?: string;
}

export type StoreImageKind =
  | "header"
  | "capsule"
  | "small-capsule"
  | "hero-capsule"
  | "library-capsule"
  | "library-hero";

/** An image asset listed by the store for an app, so it exists on the CDN. */
export interface StoreImage {
  kind: StoreImageKind;
  url: string;
}

/** Store asset keys exposed as images, in display order. Apps only list the ones they have. */
const STORE_IMAGE_ASSETS: ReadonlyArray<readonly [StoreImageKind, string]> = [
  ["header", "header"],
  ["capsule", "main_capsule"],
  ["small-capsule", "small_capsule"],
  ["hero-capsule", "hero_capsule"],
  ["library-capsule", "library_capsule"],
  ["library-hero", "library_hero"],
];

/** Light 600x338 version of a store screenshot: the full image weighs 1 to 2 MB. */
export function screenshotThumbnail(url: string): string {
  return url.replace(/\.jpg(\?.*)?$/, ".600x338.jpg$1");
}

export interface StoreItem {
  appid: number;
  name: string;
  /** Steam store type: 0 = game, 4 = DLC. */
  type: number;
  visible: boolean;
  parentAppId?: number;
  isFree: boolean;
  shortDescription?: string;
  developers: string[];
  publishers: string[];
  releaseTimestamp?: number;
  priceFinalCents?: number;
  priceInitialCents?: number;
  discountPct?: number;
  /** End of the current promotion (unix seconds), when Steam announces one. */
  discountEndTimestamp?: number;
  priceFormatted?: string;
  priceInitialFormatted?: string;
  assets: StoreItemAssets;
  /** Every image asset the store lists for the app (screenshots are in `screenshots`). */
  images: StoreImage[];
  /** Community icon hash (use with media.steampowered.com/steamcommunity/public/images/apps). */
  communityIcon?: string;
  /** Full-size screenshots (see `screenshotThumbnail` for a light version). */
  screenshots: string[];
  platforms: { windows: boolean; mac: boolean; linux: boolean };
  reviews?: { percentPositive: number; count: number; label: string };
  /** 3 = verified, 2 = playable, 1 = unsupported, 0 = unknown. */
  deckCategory?: number;
  /** Steam tag ids, most popular first (names come from `getTagNames`). */
  tagIds: number[];
  /** Steam feature category 29: the game has trading cards. */
  hasTradingCards: boolean;
}

const DECK_LABELS: Record<number, string> = {
  3: "Vérifié",
  2: "Jouable",
  1: "Non pris en charge",
  0: "Inconnu",
};

/** French label of a Steam Deck compatibility category ("Inconnu" when Steam has no verdict). */
export function deckCompatibilityLabel(category: number | undefined): string {
  return DECK_LABELS[category ?? 0] ?? "Inconnu";
}

/* eslint-disable @typescript-eslint/no-explicit-any */
function toStoreItem(raw: any): StoreItem | null {
  if (!raw || raw.success !== 1 || !raw.appid) return null;

  const format: string | undefined = raw.assets?.asset_url_format;
  const asset = (file?: string) =>
    format && file ? ASSET_BASE + format.replace("${FILENAME}", file) : undefined;

  const option = raw.best_purchase_option;
  const reviews = raw.reviews?.summary_filtered;
  const releaseTs = raw.release?.steam_release_date;
  const price = (v: unknown) => (v == null ? undefined : Number(v));

  return {
    appid: raw.appid,
    name: raw.name ?? `App ${raw.appid}`,
    type: raw.type ?? 0,
    visible: raw.visible !== false,
    parentAppId: raw.related_items?.parent_appid,
    isFree: raw.is_free === true,
    shortDescription: raw.basic_info?.short_description,
    developers: (raw.basic_info?.developers ?? []).map((d: any) => d.name),
    publishers: (raw.basic_info?.publishers ?? []).map((p: any) => p.name),
    releaseTimestamp: releaseTs > 0 ? releaseTs : undefined,
    priceFinalCents: price(option?.final_price_in_cents),
    priceInitialCents: price(option?.original_price_in_cents ?? option?.final_price_in_cents),
    discountPct: option?.discount_pct,
    discountEndTimestamp: Number(option?.active_discounts?.[0]?.discount_end_date) || undefined,
    priceFormatted: option?.formatted_final_price,
    priceInitialFormatted: option?.formatted_original_price,
    assets: {
      header: asset(raw.assets?.header),
      capsule: asset(raw.assets?.main_capsule),
      smallCapsule: asset(raw.assets?.small_capsule),
      hero: asset(raw.assets?.library_hero),
      portrait: asset(raw.assets?.library_capsule_2x ?? raw.assets?.library_capsule),
      background: asset(raw.assets?.raw_page_background ?? raw.assets?.page_background),
    },
    images: STORE_IMAGE_ASSETS.flatMap(([kind, key]) => {
      const url = asset(raw.assets?.[key]);
      return url ? [{ kind, url }] : [];
    }),
    communityIcon: raw.assets?.community_icon,
    screenshots: (raw.screenshots?.all_ages_screenshots ?? [])
      .map((s: any) => (s.filename ? ASSET_BASE + s.filename : ""))
      .filter(Boolean),
    platforms: {
      windows: raw.platforms?.windows === true,
      mac: raw.platforms?.mac === true,
      linux: raw.platforms?.linux === true,
    },
    reviews: reviews?.review_count
      ? {
          percentPositive: reviews.percent_positive,
          count: reviews.review_count,
          label: reviews.review_score_label ?? "",
        }
      : undefined,
    deckCategory: raw.platforms?.steam_deck_compat_category,
    tagIds: Array.isArray(raw.tagids) ? raw.tagids.filter((id: unknown) => typeof id === "number") : [],
    hasTradingCards: featureCategories(raw.categories?.feature_categoryids).includes(29),
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/** Category ids come as an array on top-level items and as a space-separated string on nested ones. */
function featureCategories(value: unknown): number[] {
  if (Array.isArray(value)) return value.map(Number);
  if (typeof value === "string") return value.split(" ").filter(Boolean).map(Number);
  return [];
}

function buildItemsUrl(appIds: number[], locale: StoreLocale): string {
  const input = {
    ids: appIds.map((appid) => ({ appid })),
    context: { language: locale.language, country_code: locale.country, steam_realm: 1 },
    data_request: {
      include_basic_info: true,
      include_assets: true,
      include_release: true,
      include_platforms: true,
      include_screenshots: true,
      include_reviews: true,
      include_tag_count: TAGS_PER_ITEM,
    },
  };
  return `${ITEMS_URL}?input_json=${encodeURIComponent(JSON.stringify(input))}`;
}

/**
 * Fetch store items for many apps (100 per request, cached 12 h).
 * Apps unknown to the store are simply absent from the returned map.
 */
export async function getStoreItems(
  appIds: number[],
  locale: StoreLocale = DEFAULT_STORE_LOCALE
): Promise<Map<number, StoreItem>> {
  const result = new Map<number, StoreItem>();
  const missing: number[] = [];

  await Promise.all(
    [...new Set(appIds)].map(async (id) => {
      const hit = await peekCache<StoreItem | false>(itemKey(locale, id));
      if (hit) result.set(id, hit);
      else if (hit === undefined) missing.push(id);
    })
  );

  const batches: number[][] = [];
  for (let i = 0; i < missing.length; i += BATCH_SIZE) {
    batches.push(missing.slice(i, i + BATCH_SIZE));
  }

  await mapLimit(batches, 3, async (batch) => {
    const data = await fetchJson<{ response?: { store_items?: unknown[] } }>(
      buildItemsUrl(batch, locale),
      { timeoutMs: 20_000 }
    );
    const items = data?.response?.store_items;
    if (!items) return;

    const found = new Set<number>();
    for (const raw of items) {
      const item = toStoreItem(raw);
      if (!item) continue;
      found.add(item.appid);
      result.set(item.appid, item);
      storeCache(itemKey(locale, item.appid), ITEM_TTL, item);
    }
    // Remember unknown apps so we don't ask again on every sync
    for (const id of batch) {
      if (!found.has(id)) storeCache(itemKey(locale, id), ITEM_TTL, false);
    }
  });

  return result;
}

export async function getStoreItem(appId: number, locale: StoreLocale = DEFAULT_STORE_LOCALE): Promise<StoreItem | null> {
  return (await getStoreItems([appId], locale)).get(appId) ?? null;
}

/**
 * Minimal AppDetails built from a store item — used when the (heavily rate-limited)
 * appdetails endpoint refuses to answer, so that no game is left without data.
 */
export function storeItemToAppDetails(item: StoreItem): AppDetails {
  const hasPrice = item.priceFinalCents != null && !item.isFree;
  return {
    name: item.name,
    steam_appid: item.appid,
    type: item.type === 4 ? "dlc" : "game",
    short_description: item.shortDescription,
    developers: item.developers,
    publishers: item.publishers,
    release_date: item.releaseTimestamp
      ? {
          coming_soon: item.releaseTimestamp * 1000 > Date.now(),
          date: new Date(item.releaseTimestamp * 1000).toISOString().split("T")[0],
        }
      : undefined,
    is_free: item.isFree,
    price_overview: hasPrice
      ? {
          currency: "",
          initial: item.priceInitialCents ?? item.priceFinalCents!,
          final: item.priceFinalCents!,
          discount_percent: item.discountPct ?? 0,
          initial_formatted: item.priceInitialFormatted ?? "",
          final_formatted: item.priceFormatted ?? "",
        }
      : undefined,
    header_image: item.assets.header,
    capsule_image: item.assets.capsule,
    background: item.assets.background,
    platforms: item.platforms,
    screenshots: item.screenshots.map((url, i) => ({
      id: i,
      path_thumbnail: screenshotThumbnail(url),
      path_full: url,
    })),
  };
}

// ─── Name search ──────────────────────────────────────────────────────────────

export interface StoreSearchHit {
  appid: number;
  name: string;
}

/** Finds games by (partial) name using the public store search. Best match first. */
export async function searchStoreGames(
  term: string,
  limit = 5,
  locale: StoreLocale = DEFAULT_STORE_LOCALE
): Promise<StoreSearchHit[]> {
  const query = term.trim();
  if (!query) return [];

  const key = `store-search:${localeKey(locale)}:${query.toLowerCase()}`;
  let hits = await peekCache<StoreSearchHit[]>(key);
  if (!hits) {
    const data = await fetchJson<{ items?: Array<{ id: number; name: string; type?: string }> }>(
      `https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(query)}&l=${locale.language}&cc=${locale.country}`
    );
    hits = (data?.items ?? []).map((i) => ({ appid: i.id, name: i.name }));
    if (hits.length > 0) storeCache(key, 24 * HOUR, hits);
  }
  return hits.slice(0, limit);
}
