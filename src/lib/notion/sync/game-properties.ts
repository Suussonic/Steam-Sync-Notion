/**
 * Mapping of a Steam game to the properties and cover of its Library page.
 */

import {
  getGameCapsuleImageUrl,
  getGameHeaderImageUrl,
  getStorePage,
  minutesToHours,
  type AppDetails,
  type OwnedGame,
  type RecentlyPlayedGame,
} from "@/lib/steam/api";
import type { SteamapisAppDetails } from "@/lib/steam/steamapis";
import type { ImageKind } from "@/lib/steam/images";
import type { CoverImageType } from "@/lib/config/sync-config";
import { releaseDateProperties, categoryNames } from "@/lib/notion/sync/format";
import { EMPTY_STORE_EXTRAS, priceProperties, storeItemProperties, type StoreExtras } from "@/lib/notion/sync/item-properties";
import { isoDate, richText, titleText } from "@/lib/notion/sync/upsert";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Properties = Record<string, any>;

const SIX_MONTHS_SECONDS = 60 * 60 * 24 * 180;

const multiSelect = (names: string[]) => ({ multi_select: names.map((name) => ({ name })) });

/** Cover image of the page, according to the user's configuration. */
export function resolveCoverUrl(
  type: CoverImageType,
  appId: number,
  images: Partial<Record<ImageKind, string>>,
  store?: AppDetails
): string {
  const header = store?.header_image ?? images.header ?? getGameHeaderImageUrl(appId);
  switch (type) {
    case "capsule":
      return images.capsule ?? header;
    case "hero":
      // library_hero is wide (1920x620): fall back to the header when the game has none
      return images.hero ?? header;
    case "icon":
      return images.icon ?? header;
    default:
      return header;
  }
}

/** Reading status of a game, derived from playtime, recency and achievements. */
export function deriveStatus(game: OwnedGame, ach?: { unlocked: number; total: number }): string {
  if (game.playtime_forever === 0) return "Jamais joué";
  if (ach && ach.total > 0 && ach.unlocked === ach.total) return "Complété à 100%";
  if (game.playtime_2weeks && game.playtime_2weeks > 0) return "En cours";
  if (game.rtime_last_played && game.rtime_last_played > Date.now() / 1000 - SIX_MONTHS_SECONDS) return "En cours";
  if (game.playtime_forever < 60) return "Lancé";
  return "Joué";
}

function addPlaytime(props: Properties, game: OwnedGame, recent?: RecentlyPlayedGame): void {
  const recentMinutes = recent?.playtime_2weeks ?? game.playtime_2weeks;
  if (recentMinutes) props["Session récente (h)"] = { number: minutesToHours(recentMinutes) };

  const lastPlayed = isoDate(game.rtime_last_played);
  if (lastPlayed) props["Dernière session"] = { date: { start: lastPlayed } };

  const perPlatform: Array<[label: string, column: string, minutes: number | undefined]> = [
    ["Windows", "Windows (h)", game.playtime_windows_forever],
    ["Mac", "Mac (h)", game.playtime_mac_forever],
    ["Linux", "Linux (h)", game.playtime_linux_forever],
    ["Steam Deck", "Steam Deck (h)", game.playtime_deck_forever],
  ];
  const platforms: string[] = [];
  for (const [label, column, minutes] of perPlatform) {
    if (!minutes || minutes <= 0) continue;
    platforms.push(label);
    const hours = minutesToHours(minutes);
    if (hours > 0) props[column] = { number: hours };
  }
  if (platforms.length > 0) props.Plateformes = multiSelect(platforms);
}

/** Store API metadata (available for every game once the store batch has been fetched). */
function addStoreDetails(props: Properties, store: AppDetails): void {
  if (store.genres?.length) props.Genres = multiSelect(store.genres.map((g) => g.description));
  if (store.developers?.length) props["Développeur"] = richText(store.developers.join(", "));
  if (store.publishers?.length) props["Éditeur"] = richText(store.publishers.join(", "));
  Object.assign(props, releaseDateProperties(store.release_date));
  if (store.metacritic?.score) props.Metacritic = { number: store.metacritic.score };
  if (store.recommendations?.total) props.Recommandations = { number: store.recommendations.total };
  if (store.short_description) props.Description = richText(store.short_description);

  props.Gratuit = { checkbox: store.is_free };
  Object.assign(props, priceProperties(store));

  if (store.categories?.length) {
    const names = categoryNames(store.categories);
    if (names.length > 0) props["Catégories"] = multiSelect(names);
    // Controller support derived from the Steam category ids (28 = full, 18 = partial)
    if (store.categories.some((c) => c.id === 28)) props["Support manette"] = { select: { name: "Complet" } };
    else if (store.categories.some((c) => c.id === 18)) props["Support manette"] = { select: { name: "Partiel" } };
  }
  if (store.website) props["Site web"] = { url: store.website };
  if (Number(store.required_age ?? 0) > 0) props["Âge requis"] = { number: Number(store.required_age) };
  if (store.dlc?.length) props["Nombre de DLC"] = { number: store.dlc.length };
}

/** steamapis.com data: fills what the Store API did not provide and refines the review count. */
function addSteamapisDetails(props: Properties, details: SteamapisAppDetails, hasStore: boolean): void {
  if (!props["Site web"] && details.website) props["Site web"] = { url: details.website };
  if (!props["Support manette"]) {
    const label = details.controllerSupport === "full" ? "Complet" : details.controllerSupport === "partial" ? "Partiel" : null;
    if (label) props["Support manette"] = { select: { name: label } };
  }
  // steamapis has more precise recommendation counts
  if (details.recommendations?.total != null) props.Recommandations = { number: details.recommendations.total };
  if (!props["Âge requis"] && details.requiredAge > 0) props["Âge requis"] = { number: details.requiredAge };
  if (!props["Catégories"] && details.categories?.length) {
    const names = categoryNames(details.categories);
    if (names.length > 0) props["Catégories"] = multiSelect(names);
  }
  if (!props["Nombre de DLC"] && details.dlc?.length) props["Nombre de DLC"] = { number: details.dlc.length };

  if (hasStore) return;
  if (details.genres?.length) props.Genres = multiSelect(details.genres.map((g) => g.description));
  if (details.developers?.length) props["Développeur"] = richText(details.developers.join(", "));
  if (details.publishers?.length) props["Éditeur"] = richText(details.publishers.join(", "));
  if (details.metacritic?.score != null) props.Metacritic = { number: details.metacritic.score };
  props.Gratuit = { checkbox: details.isFree };
  if (!details.isFree && details.priceOverview?.final != null) props["Prix"] = { number: details.priceOverview.final / 100 };
}

export function buildGameProperties(
  game: OwnedGame,
  images: Partial<Record<ImageKind, string>>,
  recent?: RecentlyPlayedGame,
  ach?: { unlocked: number; total: number },
  store?: AppDetails,
  playerCount?: number,
  steamapis?: SteamapisAppDetails,
  extras: StoreExtras = EMPTY_STORE_EXTRAS
): Properties {
  const props: Properties = {
    Jeu: titleText(game.name),
    "App ID": { number: game.appid },
    "Temps de jeu (h)": { number: minutesToHours(game.playtime_forever) },
    "Page Steam": { url: getStorePage(game.appid) },
    Statut: { select: { name: deriveStatus(game, ach) } },
  };

  addPlaytime(props, game, recent);
  if (playerCount && playerCount > 0) props["Joueurs actuels"] = { number: playerCount };
  if (ach && ach.total > 0) {
    props["Succès débloqués"] = { number: ach.unlocked };
    props["Total succès"] = { number: ach.total };
    props["% Succès"] = { number: Math.round((ach.unlocked / ach.total) * 100) };
  }

  if (store) addStoreDetails(props, store);
  if (steamapis) addSteamapisDetails(props, steamapis, !!store);
  Object.assign(props, storeItemProperties(extras.items.get(game.appid), extras));

  // Only verified image URLs (store asset list, then checked CDN paths): Notion never shows a broken image
  const header = store?.header_image ?? images.header ?? getGameHeaderImageUrl(game.appid);
  props["Header (URL)"] = { url: header };
  props["Capsule (URL)"] = { url: images.capsule ?? store?.capsule_image ?? getGameCapsuleImageUrl(game.appid) };
  props["Portrait (URL)"] = { url: images.portrait ?? images.header ?? getGameHeaderImageUrl(game.appid) };

  return props;
}
