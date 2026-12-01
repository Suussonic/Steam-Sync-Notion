/**
 * DLC of a game: data model and the inline "DLC" table of the game page.
 *
 * Steam does not tell which DLC an account owns: GetOwnedGames never lists them, even when the
 * DLC is asked for explicitly. The "Possédé" box is therefore only checked by the sync when
 * ownership is proven (the DLC is in the owned apps list, or the user ticked "Tous les DLC
 * possédés" on the game page). Otherwise it is left to the user, and the sync never unchecks it.
 */

import type { Client } from "@notionhq/client";
import type { BlockObjectRequest } from "@notionhq/client/build/src/api-endpoints";
import type { AppDetails, DlcDetail } from "@/lib/steam/api";
import { screenshotThumbnail, type StoreImageKind } from "@/lib/steam/store";
import { parseSteamDate } from "@/lib/notion/sync/format";
import { findOrCreateInlineDatabase } from "@/lib/notion/sync/scaffold";
import { fileCountProperty, numberProperty, upsertPages } from "@/lib/notion/sync/upsert";

export interface DlcImage {
  label: string;
  url: string;
}

export interface DlcItem {
  appId: number;
  name: string;
  /** Ownership is proven. False means "not known", not "missing". */
  owned: boolean;
  /** ISO date (YYYY-MM-DD). */
  releaseDate?: string;
  priceFinalCents?: number;
  priceInitialCents?: number;
  discountPct?: number;
  isFree?: boolean;
  /** Header image, used as page cover. */
  imageUrl?: string;
  /** Every image available for the DLC. */
  images: DlcImage[];
}

export interface DlcSources {
  gameAppId: number;
  store: AppDetails | undefined;
  /** Apps the Steam API lists as owned. DLC practically never appear in it. */
  ownedAppIds: Set<number>;
  /** The user declared on the game page that every DLC is owned. */
  allOwned: boolean;
  storeDetails: Map<number, AppDetails>;
  dlcDetails?: Map<number, DlcDetail[]>;
}

const DLC_TABLE_TITLE = "DLC";
const GALLERY_HEADING = "Images";
const MAX_SCREENSHOTS = 8;

const IMAGE_LABELS: Record<StoreImageKind, string> = {
  header: "En-tête",
  capsule: "Capsule",
  "small-capsule": "Petite capsule",
  "hero-capsule": "Capsule héros",
  "library-capsule": "Jaquette",
  "library-hero": "Bannière",
};

/** Store assets first, then screenshot thumbnails; a URL is never listed twice. */
function collectImages(assets: Array<{ label: string; url?: string }>, screenshots: string[]): DlcImage[] {
  const images: DlcImage[] = [];
  const seen = new Set<string>();
  const add = (label: string, url?: string) => {
    if (!url || seen.has(url)) return;
    seen.add(url);
    images.push({ label, url });
  };
  for (const asset of assets) add(asset.label, asset.url);
  screenshots.slice(0, MAX_SCREENSHOTS).forEach((url, i) => add(`Capture ${i + 1}`, url));
  return images;
}

/**
 * Builds the DLC items of a game.
 * Primary source: `dlcDetails` (IStoreBrowseService, names and images for every DLC).
 * Fallback: `storeDetails` (appdetails, only available for some DLC).
 */
export function buildDlcItems({
  gameAppId,
  store,
  ownedAppIds,
  allOwned,
  storeDetails,
  dlcDetails,
}: DlcSources): DlcItem[] {
  if (!store?.dlc || store.dlc.length === 0) return [];

  const browseByAppId = new Map<number, DlcDetail>((dlcDetails?.get(gameAppId) ?? []).map((d) => [d.appId, d]));

  return store.dlc.map((dlcId): DlcItem => {
    const owned = allOwned || ownedAppIds.has(dlcId);
    const browse = browseByAppId.get(dlcId);
    const fallback = storeDetails.get(dlcId);
    const fallbackDate =
      fallback?.release_date && !fallback.release_date.coming_soon
        ? parseSteamDate(fallback.release_date.date) ?? undefined
        : undefined;

    if (browse) {
      const images = collectImages(
        browse.images.map(({ kind, url }) => ({ label: IMAGE_LABELS[kind], url })),
        browse.screenshots.map(screenshotThumbnail)
      );
      return {
        appId: dlcId,
        name: browse.name,
        owned,
        releaseDate: browse.releaseTimestamp
          ? new Date(browse.releaseTimestamp * 1000).toISOString().split("T")[0]
          : fallbackDate,
        isFree: browse.isFree,
        priceFinalCents: browse.priceFinalCents,
        priceInitialCents: browse.priceInitialCents,
        discountPct: browse.discountPct,
        imageUrl: browse.headerImage ?? images[0]?.url,
        images,
      };
    }

    if (fallback) {
      const images = collectImages(
        [
          { label: IMAGE_LABELS.header, url: fallback.header_image },
          { label: IMAGE_LABELS.capsule, url: fallback.capsule_image },
        ],
        (fallback.screenshots ?? []).map((s) => s.path_thumbnail)
      );
      return {
        appId: dlcId,
        name: fallback.name ?? `DLC ${dlcId}`,
        owned,
        releaseDate: fallbackDate,
        isFree: fallback.is_free,
        priceFinalCents: fallback.price_overview?.final,
        priceInitialCents: fallback.price_overview?.initial,
        discountPct: fallback.price_overview?.discount_percent,
        imageUrl: fallback.header_image ?? images[0]?.url,
        images,
      };
    }

    return { appId: dlcId, name: `DLC ${dlcId}`, owned, images: [] };
  });
}

function buildDlcDbSchema(priceFormat: string) {
  return {
    Nom: { title: {} },
    "App ID": { number: { format: "number" as const } },
    Prix: { number: { format: priceFormat } },
    "Prix initial": { number: { format: priceFormat } },
    "Remise (%)": { number: { format: "number" as const } },
    "Date de sortie": { date: {} },
    Possédé: { checkbox: {} },
    Gratuit: { checkbox: {} },
    "Image (URL)": { url: {} },
    "Page Steam": { url: {} },
    Images: { files: {} },
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function buildDlcPageProperties(dlc: DlcItem): Record<string, any> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const props: Record<string, any> = {
    Nom: { title: [{ text: { content: dlc.name.slice(0, 2000) } }] },
    "App ID": { number: dlc.appId },
    Gratuit: { checkbox: dlc.isFree ?? false },
    "Page Steam": { url: `https://store.steampowered.com/app/${dlc.appId}` },
    Images: { files: dlc.images.map(({ label, url }) => ({ name: label, type: "external", external: { url } })) },
  };
  // Only ever written as true: the user may have ticked the box themselves
  if (dlc.owned) props["Possédé"] = { checkbox: true };
  if (dlc.releaseDate) props["Date de sortie"] = { date: { start: dlc.releaseDate } };
  if (!dlc.isFree) {
    if (dlc.priceFinalCents != null) props["Prix"] = { number: dlc.priceFinalCents / 100 };
    if (dlc.priceInitialCents != null && dlc.priceInitialCents !== dlc.priceFinalCents) {
      props["Prix initial"] = { number: dlc.priceInitialCents / 100 };
    }
    if (dlc.discountPct != null && dlc.discountPct > 0) props["Remise (%)"] = { number: dlc.discountPct };
  }
  if (dlc.imageUrl) props["Image (URL)"] = { url: dlc.imageUrl };
  return props;
}

/** "Images" heading followed by every image of the DLC, captioned with its kind. */
function buildDlcGalleryBlocks(images: DlcImage[]): BlockObjectRequest[] {
  if (images.length === 0) return [];
  return [
    {
      type: "heading_3",
      heading_3: { rich_text: [{ type: "text", text: { content: GALLERY_HEADING } }], color: "default", is_toggleable: false },
    },
    ...images.map(
      ({ label, url }): BlockObjectRequest => ({
        type: "image",
        image: { type: "external", external: { url }, caption: [{ type: "text", text: { content: label } }] },
      })
    ),
  ];
}

/**
 * Creates or updates the inline DLC table of a game page. Existing page content is never
 * deleted: the table is only added when absent, then its rows are upserted. Each row carries
 * every image of the DLC, in its "Images" column and in the body of its page.
 * Returns the data source id (stored in the "DLC DB" property of the game).
 */
export async function syncGameDlcDatabase(
  notion: Client,
  gamePageId: string,
  dlcItems: DlcItem[],
  existingDlcDbId: string | undefined,
  priceFormat: string
): Promise<string> {
  const dbId = await findOrCreateInlineDatabase(
    notion,
    gamePageId,
    existingDlcDbId,
    DLC_TABLE_TITLE,
    buildDlcDbSchema(priceFormat)
  );

  await upsertPages({
    notion,
    dbId,
    items: dlcItems,
    existingKey: (page) => numberProperty(page, "App ID")?.toString(),
    keyOf: (dlc) => String(dlc.appId),
    batchSize: 3,
    delayMs: 600,
    build: (dlc) => {
      const gallery = buildDlcGalleryBlocks(dlc.images);
      return {
        properties: buildDlcPageProperties(dlc),
        cover: dlc.imageUrl,
        children: gallery,
        // Rows made by an older version have neither the column nor the gallery
        backfill: { needed: (page) => fileCountProperty(page, "Images") === 0, blocks: gallery },
      };
    },
  });

  return dbId;
}
