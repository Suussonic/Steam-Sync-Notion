import { describe, expect, it } from "vitest";
import type { DlcDetail } from "@/lib/steam/api";
import { buildDlcItems, buildDlcPageProperties, type DlcItem } from "@/lib/notion/sync/dlc";

const GAME = 3787240;

function detail(overrides: Partial<DlcDetail> & { appId: number }): DlcDetail {
  return { name: `DLC ${overrides.appId}`, isFree: false, images: [], screenshots: [], ...overrides };
}

function items(options: { dlc: DlcDetail[]; ownedAppIds?: number[]; allOwned?: boolean }): DlcItem[] {
  return buildDlcItems({
    gameAppId: GAME,
    store: { name: "Jeu", steam_appid: GAME, is_free: false, dlc: options.dlc.map((d) => d.appId) },
    ownedAppIds: new Set(options.ownedAppIds ?? []),
    allOwned: options.allOwned ?? false,
    storeDetails: new Map(),
    dlcDetails: new Map([[GAME, options.dlc]]),
  });
}

describe("buildDlcItems", () => {
  it("does not claim ownership Steam cannot prove", () => {
    expect(items({ dlc: [detail({ appId: 1 })] })[0].owned).toBe(false);
  });

  it("proves ownership from the owned apps list or from 'Tous les DLC possédés'", () => {
    expect(items({ dlc: [detail({ appId: 1 }), detail({ appId: 2 })], ownedAppIds: [2] }).map((d) => d.owned)).toEqual([false, true]);
    expect(items({ dlc: [detail({ appId: 1 }), detail({ appId: 2 })], allOwned: true }).every((d) => d.owned)).toBe(true);
  });

  it("lists store assets first, then at most 8 screenshots as thumbnails, never the same URL twice", () => {
    const screenshots = Array.from({ length: 12 }, (_, i) => `https://cdn/shot${i}.jpg?t=1`);
    const [dlc] = items({
      dlc: [
        detail({
          appId: 1,
          images: [
            { kind: "header", url: "https://cdn/header.jpg" },
            { kind: "capsule", url: "https://cdn/header.jpg" },
            { kind: "small-capsule", url: "https://cdn/small.jpg" },
          ],
          screenshots,
        }),
      ],
    });
    expect(dlc.images.map((i) => i.label).slice(0, 2)).toEqual(["En-tête", "Petite capsule"]);
    const shots = dlc.images.filter((i) => i.label.startsWith("Capture"));
    expect(shots).toHaveLength(8);
    expect(shots[0].url).toBe("https://cdn/shot0.600x338.jpg?t=1");
    expect(new Set(dlc.images.map((i) => i.url)).size).toBe(dlc.images.length);
  });

  it("returns nothing for a game without DLC", () => {
    expect(
      buildDlcItems({ gameAppId: GAME, store: undefined, ownedAppIds: new Set(), allOwned: false, storeDetails: new Map() })
    ).toEqual([]);
  });
});

describe("buildDlcPageProperties", () => {
  const base: DlcItem = { appId: 1, name: "Pack", owned: false, images: [] };

  it("never writes 'Possédé' as false, so a box ticked by hand is never reset", () => {
    expect(buildDlcPageProperties(base)).not.toHaveProperty("Possédé");
    expect(buildDlcPageProperties({ ...base, owned: true }).Possédé).toEqual({ checkbox: true });
  });

  it("writes the price columns under their current names", () => {
    const props = buildDlcPageProperties({ ...base, priceFinalCents: 499, priceInitialCents: 999, discountPct: 50 });
    expect(props.Prix).toEqual({ number: 4.99 });
    expect(props["Prix initial"]).toEqual({ number: 9.99 });
    expect(props["Remise (%)"]).toEqual({ number: 50 });
    expect(props).not.toHaveProperty("Prix (€)");
  });
});
