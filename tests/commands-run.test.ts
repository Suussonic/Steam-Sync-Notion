import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AppDetails } from "@/lib/steam/api";
import type { StoreItem } from "@/lib/steam/store";
import { runCommand } from "@/lib/steam/commands";

const getAppDetails = vi.fn();
const getStoreItem = vi.fn();
const searchStoreGames = vi.fn();
const getTagNames = vi.fn();

vi.mock("@/lib/steam/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/steam/api")>()),
  getAppDetails: (...args: unknown[]) => getAppDetails(...args),
}));
vi.mock("@/lib/steam/store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/steam/store")>()),
  getStoreItem: (...args: unknown[]) => getStoreItem(...args),
  searchStoreGames: (...args: unknown[]) => searchStoreGames(...args),
}));
vi.mock("@/lib/steam/tags", () => ({ getTagNames: (...args: unknown[]) => getTagNames(...args) }));

function item(overrides: Partial<StoreItem> = {}): StoreItem {
  return {
    appid: 1091500,
    name: "Cyberpunk 2077",
    type: 0,
    visible: true,
    isFree: false,
    developers: [],
    publishers: [],
    assets: {},
    images: [],
    screenshots: [],
    platforms: { windows: true, mac: false, linux: false },
    tagIds: [122, 4115],
    hasTradingCards: false,
    reviews: { count: 913809, percentPositive: 87, label: "très positives" },
    deckCategory: 3,
    ...overrides,
  };
}

function details(overrides: Partial<AppDetails> = {}): AppDetails {
  return { name: "Cyberpunk 2077", steam_appid: 1091500, is_free: false, ...overrides };
}

const run = (line: string, ctx = {}) => runCommand(`gameid:1091500 ${line}`, ctx);
const textOf = async (line: string, ctx = {}) => (await run(line, ctx)).text;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-01T12:00:00Z"));
  getStoreItem.mockResolvedValue(item());
  getAppDetails.mockResolvedValue(details());
  searchStoreGames.mockResolvedValue([{ appid: 1091500, name: "Cyberpunk 2077" }]);
  getTagNames.mockResolvedValue(new Map([[122, "RPG"], [4115, "Monde ouvert"]]));
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("tags", () => {
  it("lists the tags in the order Steam ranks them, named in the chosen language", async () => {
    expect(await textOf("tags")).toBe("RPG · Monde ouvert");
    expect(getTagNames).toHaveBeenCalledWith("french");
    await textOf("tags lang:german");
    expect(getTagNames).toHaveBeenLastCalledWith("german");
  });

  it("says so when the game has no tag, or the names cannot be loaded", async () => {
    getStoreItem.mockResolvedValue(item({ tagIds: [] }));
    expect(await run("tags")).toMatchObject({ ok: false, error: expect.stringContaining("Aucun tag") });

    getStoreItem.mockResolvedValue(item());
    getTagNames.mockResolvedValue(new Map());
    expect(await run("tags")).toMatchObject({ ok: false, error: expect.stringContaining("n'ont pas pu être chargés") });
  });
});

describe("discount", () => {
  const discounted = details({
    price_overview: { currency: "EUR", initial: 5999, final: 1799, discount_percent: 70, initial_formatted: "59,99€", final_formatted: "17,99€" },
  });

  it("gives the sale, both prices and the end date with its countdown", async () => {
    getAppDetails.mockResolvedValue(discounted);
    getStoreItem.mockResolvedValue(item({ discountEndTimestamp: Date.parse("2026-12-11T10:00:00Z") / 1000 }));

    const result = await run("discount");
    expect(result.text).toBe("-70 % : 17,99€ au lieu de 59,99€");
    expect(result.fields).toEqual([
      { label: "Remise", value: "-70 %" },
      { label: "Prix actuel", value: "17,99€" },
      { label: "Prix initial", value: "59,99€" },
      { label: "Fin de la promotion", value: "11 décembre 2026 (dans 10 jours)" },
    ]);
  });

  it("omits the end date when Steam announces none", async () => {
    getAppDetails.mockResolvedValue(discounted);
    expect((await run("discount")).fields).toHaveLength(3);
  });

  it("says there is no sale, or that the game is free", async () => {
    getAppDetails.mockResolvedValue(
      details({ price_overview: { currency: "EUR", initial: 5999, final: 5999, discount_percent: 0, initial_formatted: "59,99€", final_formatted: "59,99€" } })
    );
    expect(await textOf("discount")).toBe("Pas de promotion en ce moment. Prix : 59,99€");

    getStoreItem.mockResolvedValue(item({ isFree: true }));
    getAppDetails.mockResolvedValue(details({ is_free: true }));
    expect(await textOf("remise")).toContain("Gratuit");
  });
});

describe("deck", () => {
  it("gives the verdict and what it means", async () => {
    expect(await textOf("deck")).toBe("Vérifié : entièrement fonctionnel sur le Steam Deck");
    getStoreItem.mockResolvedValue(item({ deckCategory: 2 }));
    expect(await textOf("deck")).toContain("Jouable : jouable");
  });

  it("says 'Inconnu' when Valve has no verdict", async () => {
    getStoreItem.mockResolvedValue(item({ deckCategory: undefined }));
    expect(await textOf("deck")).toBe("Inconnu : pas encore évalué par Valve");
  });
});

describe("reviews", () => {
  it("gives a single value for the variants, ready to insert in a sentence", async () => {
    expect(await textOf("reviews:total")).toBe("913809");
    expect(await textOf("reviews:percent")).toBe("87 %");
    expect(await textOf("reviews label")).toBe("Très positives");
  });

  it("keeps the full summary without a variant", async () => {
    expect(await textOf("reviews")).toContain("87% positives");
  });

  it("explains that exact positive and negative counts are not available", async () => {
    expect(await run("reviews:positive")).toMatchObject({ ok: false, error: expect.stringContaining("reviews:total") });
    expect(await run("reviews:negative")).toMatchObject({ ok: false });
  });

  it("says when the game has no review yet", async () => {
    getStoreItem.mockResolvedValue(item({ reviews: undefined }));
    expect(await run("reviews:total")).toMatchObject({ ok: false, error: expect.stringContaining("Pas encore") });
  });
});

describe("release", () => {
  it("adds the countdown to a game that is not out yet", async () => {
    getAppDetails.mockResolvedValue(details({ release_date: { coming_soon: true, date: "Mar 2027" } }));
    expect(await textOf("release")).toBe("Bientôt — 1 mars 2027 (dans 90 jours)");
  });

  it("says 'demain' and 'aujourd'hui' for the last days", async () => {
    getAppDetails.mockResolvedValue(details({ release_date: { coming_soon: true, date: "2 Dec, 2026" } }));
    expect(await textOf("release")).toContain("(demain)");
    getAppDetails.mockResolvedValue(details({ release_date: { coming_soon: true, date: "1 Dec, 2026" } }));
    expect(await textOf("release")).toContain("(aujourd'hui)");
  });

  it("gives the date of a released game, without countdown", async () => {
    getAppDetails.mockResolvedValue(details({ release_date: { coming_soon: false, date: "10 Dec, 2020" } }));
    expect(await textOf("release")).toBe("10 décembre 2020");
  });

  it("keeps Steam's own text when the date cannot be read", async () => {
    getAppDetails.mockResolvedValue(details({ release_date: { coming_soon: true, date: "Q1 2027" } }));
    expect(await textOf("release")).toBe("Bientôt — Q1 2027");
  });

  it("falls back on the store item when appdetails has nothing", async () => {
    getAppDetails.mockResolvedValue(null);
    getStoreItem.mockResolvedValue(item({ releaseTimestamp: Date.parse("2027-03-01T00:00:00Z") / 1000 }));
    expect(await textOf("release")).toBe("Bientôt — 1 mars 2027 (dans 90 jours)");
  });
});

describe("language and country", () => {
  const french = { language: "french", country: "FR" };

  it("uses the user's settings when the command gives none", async () => {
    await run("price", { locale: { language: "german", country: "DE" } });
    expect(getStoreItem).toHaveBeenCalledWith(1091500, { language: "german", country: "DE" });
    expect(getAppDetails).toHaveBeenCalledWith(1091500, { language: "german", country: "DE" });
  });

  it("falls back on French and France without any setting", async () => {
    await run("price");
    expect(getStoreItem).toHaveBeenCalledWith(1091500, french);
  });

  it("lets lang: and country: override the settings one at a time", async () => {
    await run("price lang:english country:US", { locale: { language: "german", country: "DE" } });
    expect(getStoreItem).toHaveBeenLastCalledWith(1091500, { language: "english", country: "US" });

    await run("price country:GB", { locale: { language: "german", country: "DE" } });
    expect(getStoreItem).toHaveBeenLastCalledWith(1091500, { language: "german", country: "GB" });
  });

  it("searches a game by name in the chosen language", async () => {
    await runCommand("gamename:hades price lang:english country:US");
    expect(searchStoreGames).toHaveBeenCalledWith("hades", 1, { language: "english", country: "US" });
  });

  it("reports the command as understood, with its variant and locale", async () => {
    expect((await run("reviews:total lang:english")).command).toBe("gameid:1091500 reviews:total lang:english");
  });
});
