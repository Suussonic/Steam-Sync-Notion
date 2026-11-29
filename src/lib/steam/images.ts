/**
 * Steam game image resolver.
 *
 * Steam does not publish every asset for every app (old games have no hero,
 * DLC have no logo…). Notion shows a broken image for a 404, so we only hand
 * out URLs that are known to exist: first the assets listed by the store, then
 * well-known CDN paths verified with a cached HEAD request.
 */

import { cached, DAY, HOUR } from "@/lib/infra/cache";
import { fetchRetry, mapLimit } from "@/lib/infra/http";
import { getStoreItem, type StoreItem } from "@/lib/steam/store";

export type ImageKind =
  | "header"
  | "capsule"
  | "capsule-small"
  | "hero"
  | "portrait"
  | "logo"
  | "background"
  | "icon";

export const IMAGE_KINDS: readonly ImageKind[] = [
  "header",
  "capsule",
  "capsule-small",
  "hero",
  "portrait",
  "logo",
  "background",
  "icon",
];

const ASSET_CDN = "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps";
const LEGACY_CDN = "https://cdn.cloudflare.steamstatic.com/steam/apps";

/** Well-known CDN paths per image kind, best first. */
function fallbackCandidates(appId: number, kind: ImageKind): string[] {
  switch (kind) {
    case "header":
      return [`${ASSET_CDN}/${appId}/header.jpg`, `${LEGACY_CDN}/${appId}/header.jpg`];
    case "capsule":
      return [`${ASSET_CDN}/${appId}/capsule_616x353.jpg`, `${LEGACY_CDN}/${appId}/capsule_616x353.jpg`];
    case "capsule-small":
      return [`${ASSET_CDN}/${appId}/capsule_231x87.jpg`, `${LEGACY_CDN}/${appId}/capsule_231x87.jpg`];
    case "hero":
      return [`${ASSET_CDN}/${appId}/library_hero.jpg`, `${LEGACY_CDN}/${appId}/library_hero.jpg`];
    case "portrait":
      return [
        `${ASSET_CDN}/${appId}/library_600x900_2x.jpg`,
        `${ASSET_CDN}/${appId}/library_600x900.jpg`,
        `${LEGACY_CDN}/${appId}/library_600x900_2x.jpg`,
      ];
    case "logo":
      return [`${ASSET_CDN}/${appId}/logo.png`, `${LEGACY_CDN}/${appId}/logo.png`];
    case "background":
      return [`${LEGACY_CDN}/${appId}/page_bg_generated_v6b.jpg`, `${ASSET_CDN}/${appId}/page_bg_raw.jpg`];
    case "icon":
      return [];
  }
}

/** True when the URL answers with a 2xx. Cached for a day. */
export async function urlExists(url: string): Promise<boolean> {
  return cached<boolean>(`url-exists:${url}`, DAY, async () => {
    try {
      let res = await fetchRetry(url, { method: "HEAD", timeoutMs: 8_000, retries: 1 });
      if (res.status === 405 || res.status === 403) {
        res = await fetchRetry(url, { headers: { Range: "bytes=0-0" }, timeoutMs: 8_000, retries: 0 });
      }
      return res.ok;
    } catch {
      return false;
    }
  });
}

export function getCommunityIconUrl(appId: number, iconHash: string): string {
  return `https://media.steampowered.com/steamcommunity/public/images/apps/${appId}/${iconHash}.jpg`;
}

function storeAsset(item: StoreItem | null, kind: ImageKind): string | undefined {
  if (!item) return undefined;
  switch (kind) {
    case "header":
      return item.assets.header;
    case "capsule":
      return item.assets.capsule;
    case "capsule-small":
      return item.assets.smallCapsule;
    case "hero":
      return item.assets.hero;
    case "portrait":
      return item.assets.portrait;
    case "background":
      return item.assets.background;
    default:
      return undefined;
  }
}

export interface ResolveImageOptions {
  /** `img_icon_url` hash from GetOwnedGames — used for the "icon" kind. */
  iconHash?: string;
  /** Already fetched store item, to avoid a lookup. */
  storeItem?: StoreItem | null;
}

/** Resolves one image of a game to a URL that exists, or null. */
export async function resolveGameImage(
  appId: number,
  kind: ImageKind,
  options: ResolveImageOptions = {}
): Promise<string | null> {
  const item =
    options.storeItem !== undefined ? options.storeItem : await getStoreItem(appId).catch(() => null);

  if (kind === "icon") {
    const hash = options.iconHash ?? item?.communityIcon;
    return hash ? getCommunityIconUrl(appId, hash) : null;
  }

  const fromStore = storeAsset(item, kind);
  if (fromStore) return fromStore;

  for (const candidate of fallbackCandidates(appId, kind)) {
    if (await urlExists(candidate)) return candidate;
  }
  return null;
}

/** Resolves every image kind of a game (missing ones are omitted). */
export async function resolveGameImages(
  appId: number,
  options: ResolveImageOptions = {}
): Promise<Partial<Record<ImageKind, string>>> {
  const item =
    options.storeItem !== undefined ? options.storeItem : await getStoreItem(appId).catch(() => null);
  const urls = await mapLimit(IMAGE_KINDS, 4, (kind) =>
    resolveGameImage(appId, kind, { ...options, storeItem: item })
  );
  const result: Partial<Record<ImageKind, string>> = {};
  IMAGE_KINDS.forEach((kind, i) => {
    if (urls[i]) result[kind] = urls[i]!;
  });
  return result;
}

/** Cached wrapper used by the sync: all verified images for a game in one call. */
export function getGameImages(
  appId: number,
  options: ResolveImageOptions = {}
): Promise<Partial<Record<ImageKind, string>>> {
  return cached(`game-images:${appId}:${options.iconHash ?? ""}`, 6 * HOUR, () =>
    resolveGameImages(appId, options)
  );
}
