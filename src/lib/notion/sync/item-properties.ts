/**
 * Properties shared by the Library and Wishlist databases: tags, reviews, Steam Deck
 * verdict and prices. Both databases use the same column names, so a game reads the same everywhere.
 */

import type { AppDetails } from "@/lib/steam/api";
import { deckCompatibilityLabel, type StoreItem } from "@/lib/steam/store";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Properties = Record<string, any>;

/** What the batch store request knows about the games, besides the full app details. */
export interface StoreExtras {
  items: Map<number, StoreItem>;
  /** Tag id to name, in the configured language. Empty when Steam could not be reached. */
  tagNames: Map<number, string>;
  /** Tags written per game; 0 leaves the tags column alone. */
  maxTags: number;
}

export const EMPTY_STORE_EXTRAS: StoreExtras = { items: new Map(), tagNames: new Map(), maxTags: 0 };

/** Notion option names cannot contain commas and stop at 100 characters. */
const optionName = (name: string) => name.replace(/,/g, " ").replace(/\s+/g, " ").trim().slice(0, 100);

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Tags of a game, most popular first. */
function tagsOf(item: StoreItem, extras: StoreExtras): string[] {
  const names = item.tagIds
    .map((id) => extras.tagNames.get(id))
    .filter((name): name is string => !!name)
    .map(optionName)
    .filter(Boolean);
  return [...new Set(names)].slice(0, extras.maxTags);
}

/** Tags, review summary and Steam Deck verdict of a game. Nothing is written for data Steam does not have. */
export function storeItemProperties(item: StoreItem | undefined, extras: StoreExtras): Properties {
  const props: Properties = {};
  if (!item) return props;

  if (extras.maxTags > 0) {
    const tags = tagsOf(item, extras);
    if (tags.length > 0) props.Tags = { multi_select: tags.map((name) => ({ name })) };
  }
  if (item.reviews) {
    props["Avis (total)"] = { number: item.reviews.count };
    props["Avis positifs (%)"] = { number: item.reviews.percentPositive };
    if (item.reviews.label) props["Évaluation"] = { select: { name: optionName(capitalize(item.reviews.label)) } };
  }
  props["Compatibilité Deck"] = { select: { name: deckCompatibilityLabel(item.deckCategory) } };
  return props;
}

/**
 * Price columns, in the currency of the configured country. A free game is priced 0, so a game that
 * became free does not keep its old price; a game with no price yet leaves the columns untouched.
 */
export function priceProperties(store: AppDetails): Properties {
  if (store.is_free) {
    return {
      Prix: { number: 0 },
      "Prix initial": { number: 0 },
      "Remise (%)": { number: 0 },
      Tarification: { select: { name: "Gratuit" } },
    };
  }
  const price = store.price_overview;
  if (!price) return {};
  return {
    Prix: { number: price.final / 100 },
    "Prix initial": { number: price.initial / 100 },
    "Remise (%)": { number: price.discount_percent },
    Tarification: { select: { name: price.discount_percent > 0 ? "En promotion" : "Payant" } },
  };
}
