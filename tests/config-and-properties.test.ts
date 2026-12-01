import { describe, expect, it } from "vitest";
import { missingRequiredEnv } from "@/lib/config/env";
import { DEFAULT_NOTION_SYNC_CONFIG, resolveSyncConfig, sanitizeSyncConfig } from "@/lib/config/sync-config";
import { priceNumberFormat, STORE_COUNTRIES, STORE_LANGUAGES } from "@/lib/config/store-locale";
import { priceProperties, storeItemProperties } from "@/lib/notion/sync/item-properties";
import type { StoreItem } from "@/lib/steam/store";

describe("resolveSyncConfig", () => {
  it("fills the sections a stored configuration does not have", () => {
    const older = { library: { ...DEFAULT_NOTION_SYNC_CONFIG.library, includeDLC: false } };
    const config = resolveSyncConfig(older as never);
    expect(config.library.includeDLC).toBe(false);
    expect(config.store).toEqual(DEFAULT_NOTION_SYNC_CONFIG.store);
  });
});

describe("sanitizeSyncConfig", () => {
  it("keeps valid options", () => {
    const config = sanitizeSyncConfig({ store: { language: "german", country: "US", maxTags: 5 }, library: { includeDLC: false } });
    expect(config.store).toEqual({ language: "german", country: "US", maxTags: 5 });
    expect(config.library.includeDLC).toBe(false);
  });

  it("falls back to the default for an unknown language or country", () => {
    const { store } = sanitizeSyncConfig({ store: { language: "klingon", country: "ZZ" } });
    expect(store.language).toBe("french");
    expect(store.country).toBe("FR");
  });

  it("clamps numbers to the range of their own option", () => {
    expect(sanitizeSyncConfig({ communityItems: { maxGames: 9999 } }).communityItems.maxGames).toBe(500);
    expect(sanitizeSyncConfig({ communityItems: { maxGames: 0 } }).communityItems.maxGames).toBe(1);
    expect(sanitizeSyncConfig({ store: { maxTags: 999 } }).store.maxTags).toBe(20);
    expect(sanitizeSyncConfig({ store: { maxTags: 0 } }).store.maxTags).toBe(0);
  });

  it("ignores wrong types, unknown options and non-objects", () => {
    const config = sanitizeSyncConfig({ library: { includeDLC: "yes", surprise: true }, unknown: {}, store: "x" });
    expect(config).toEqual(DEFAULT_NOTION_SYNC_CONFIG);
    expect(sanitizeSyncConfig(null)).toEqual(DEFAULT_NOTION_SYNC_CONFIG);
  });

  it("creates the release views by default, and lets the user turn them off", () => {
    expect(DEFAULT_NOTION_SYNC_CONFIG.wishlist.releaseViews).toBe(true);
    expect(sanitizeSyncConfig({ wishlist: { releaseViews: false } }).wishlist).toEqual({ enabled: true, releaseViews: false });
    // A configuration saved before 1.3 has no such option: it gets the default
    expect(resolveSyncConfig({ wishlist: { enabled: true } } as never).wishlist.releaseViews).toBe(true);
  });
});

describe("store locale", () => {
  it("maps a country to the Notion currency format, and unknown countries to a plain number", () => {
    expect(priceNumberFormat("FR")).toBe("euro");
    expect(priceNumberFormat("US")).toBe("dollar");
    expect(priceNumberFormat("AU")).toBe("australian_dollar");
    expect(priceNumberFormat("??")).toBe("number");
  });

  it("offers each language and country once", () => {
    expect(new Set(STORE_LANGUAGES.map((l) => l.value)).size).toBe(STORE_LANGUAGES.length);
    expect(new Set(STORE_COUNTRIES.map((c) => c.value)).size).toBe(STORE_COUNTRIES.length);
  });
});

function item(overrides: Partial<StoreItem> = {}): StoreItem {
  return {
    appid: 1,
    name: "Jeu",
    type: 0,
    visible: true,
    isFree: false,
    developers: [],
    publishers: [],
    assets: {},
    images: [],
    screenshots: [],
    platforms: { windows: true, mac: false, linux: false },
    tagIds: [122, 4115, 9999, 21],
    hasTradingCards: false,
    ...overrides,
  };
}

describe("storeItemProperties", () => {
  const tagNames = new Map([
    [122, "RPG"],
    [4115, "Monde ouvert, énorme"],
    [21, "Aventure"],
  ]);
  const extras = (maxTags: number) => ({ items: new Map(), tagNames, maxTags });

  it("writes the first tags that have a name, without commas, up to the limit", () => {
    const tags = storeItemProperties(item(), extras(2)).Tags.multi_select.map((t: { name: string }) => t.name);
    expect(tags).toEqual(["RPG", "Monde ouvert énorme"]);
  });

  it("writes no tags column when the limit is 0 or no tag is known", () => {
    expect(storeItemProperties(item(), extras(0))).not.toHaveProperty("Tags");
    expect(storeItemProperties(item({ tagIds: [9999] }), extras(5))).not.toHaveProperty("Tags");
  });

  it("writes reviews and the Steam Deck verdict", () => {
    const props = storeItemProperties(
      item({ reviews: { count: 913809, percentPositive: 87, label: "très positives" }, deckCategory: 3 }),
      extras(0)
    );
    expect(props["Avis (total)"]).toEqual({ number: 913809 });
    expect(props["Avis positifs (%)"]).toEqual({ number: 87 });
    expect(props["Évaluation"]).toEqual({ select: { name: "Très positives" } });
    expect(props["Compatibilité Deck"]).toEqual({ select: { name: "Vérifié" } });
  });

  it("says 'Inconnu' when Steam has no Deck verdict, and writes no review without any", () => {
    const props = storeItemProperties(item(), extras(0));
    expect(props["Compatibilité Deck"]).toEqual({ select: { name: "Inconnu" } });
    expect(props).not.toHaveProperty("Avis (total)");
    expect(storeItemProperties(undefined, extras(5))).toEqual({});
  });
});

describe("priceProperties", () => {
  const priced = (initial: number, final: number, discount_percent: number) => ({
    name: "Jeu",
    steam_appid: 1,
    is_free: false,
    price_overview: { currency: "EUR", initial, final, discount_percent, initial_formatted: "", final_formatted: "" },
  });

  it("describes a discounted game", () => {
    expect(priceProperties(priced(5999, 1799, 70))).toEqual({
      Prix: { number: 17.99 },
      "Prix initial": { number: 59.99 },
      "Remise (%)": { number: 70 },
      Tarification: { select: { name: "En promotion" } },
    });
  });

  it("describes a game at full price", () => {
    const props = priceProperties(priced(1999, 1999, 0));
    expect(props["Remise (%)"]).toEqual({ number: 0 });
    expect(props.Tarification).toEqual({ select: { name: "Payant" } });
  });

  it("prices a free game at 0 and leaves a game without price alone", () => {
    expect(priceProperties({ name: "Jeu", steam_appid: 1, is_free: true }).Prix).toEqual({ number: 0 });
    expect(priceProperties({ name: "Jeu", steam_appid: 1, is_free: false })).toEqual({});
  });
});

describe("missingRequiredEnv", () => {
  const complete = {
    STEAM_API_KEY: "key",
    SESSION_SECRET: "s".repeat(32),
    NOTION_CLIENT_ID: "id",
    NOTION_CLIENT_SECRET: "secret",
    NOTION_REDIRECT_URI: "https://example.com/api/auth/notion/callback",
  };

  it("accepts a complete environment", () => {
    expect(missingRequiredEnv(complete)).toEqual([]);
  });

  it("lists the names of what is absent, empty or too short, never the values", () => {
    const env = { ...complete, STEAM_API_KEY: "  ", SESSION_SECRET: "s".repeat(31), NOTION_CLIENT_ID: undefined };
    expect(missingRequiredEnv(env)).toEqual(["STEAM_API_KEY", "SESSION_SECRET", "NOTION_CLIENT_ID"]);
  });
});
