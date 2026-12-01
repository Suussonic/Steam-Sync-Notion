import { describe, expect, it, vi } from "vitest";
import type { OwnedGame } from "@/lib/steam/api";
import { syncGames, type LibraryContext, type LibraryOptions } from "@/lib/notion/sync/library";
import { createFakeNotion } from "./helpers/fake-notion";

vi.mock("@/lib/infra/logger", () => ({ syncLog: vi.fn() }));

const games = [1, 2, 3].map((appid) => ({ appid, name: `Jeu ${appid}`, playtime_forever: 0, img_icon_url: "" }) as OwnedGame);
const options: LibraryOptions = {
  coverImageType: "header",
  priceFormat: "euro",
  includeCommunityDb: false,
  includeDlcDb: false,
  achievementsInGamePages: false,
};

describe("syncGames time budget", () => {
  it("writes no game once the deadline has passed, and says so", async () => {
    const fake = createFakeNotion();
    const onDeadline = vi.fn();

    const synced = await syncGames(
      fake.notion,
      "db",
      games,
      {} as LibraryContext, // never read: every game is left for the next run
      { ...options, deadline: Date.now() - 1, onDeadline },
      () => undefined
    );

    expect(synced).toBe(0);
    expect(onDeadline).toHaveBeenCalledTimes(games.length);
    expect(fake.counts).toMatchObject({ create: 0, update: 0, append: 0 });
  });
});
