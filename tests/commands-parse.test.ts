import { describe, expect, it } from "vitest";
import { parseCommand } from "@/lib/steam/commands";

/** Narrows the parser result to a successful parse. */
function parsed(input: string) {
  const result = parseCommand(input);
  if ("error" in result) throw new Error(result.error);
  return result;
}

describe("parseCommand", () => {
  it("reads a game id and an action", () => {
    const { target, action } = parsed("/steam gameid:730 players");
    expect(target).toEqual({ type: "app", appId: 730 });
    expect(action.name).toBe("players");
  });

  it("reads a game name, quoted or not", () => {
    expect(parsed('gamename:"elden ring" price').target).toEqual({ type: "name", name: "elden ring" });
    expect(parsed("gamename:cyberpunk header").target).toEqual({ type: "name", name: "cyberpunk" });
  });

  it("treats bare words as the game name", () => {
    expect(parsed("cyberpunk header").target).toEqual({ type: "name", name: "cyberpunk" });
  });

  it("accepts an action alias", () => {
    expect(parsed("gameid:1091500 avis").action.name).toBe("reviews");
  });

  it("targets the user with 'me' and defaults to the profile", () => {
    const { target, action } = parsed("me");
    expect(target).toEqual({ type: "user" });
    expect(action.name).toBe("profile");
  });

  it("keeps a valid SteamID and drops an invalid one", () => {
    expect(parsed("steamid:76561198000000001 profile").target).toEqual({ type: "user", steamId: "76561198000000001" });
    expect(parsed("steamid:123 profile").target).toEqual({ type: "user", steamId: undefined });
  });

  it("reads the count of screenshots", () => {
    expect(parsed("gameid:730 screenshot:3").count).toBe(3);
  });

  it("explains what is missing", () => {
    expect(parseCommand("")).toHaveProperty("error");
    expect(parseCommand("header")).toHaveProperty("error");
    expect(parseCommand("gameid:abc header")).toHaveProperty("error");
    expect(parseCommand("gameid:-5 header")).toHaveProperty("error");
  });

  describe("language and country", () => {
    it("reads lang: and country:, as Steam names or short codes", () => {
      expect(parsed("gameid:730 price lang:english country:US").locale).toEqual({ language: "english", country: "US" });
      expect(parsed("gameid:730 price lang:fr").locale).toEqual({ language: "french" });
      expect(parsed("gameid:730 price pays:gb").locale).toEqual({ country: "GB" });
      expect(parsed("lang:zh gameid:730 tags").locale).toEqual({ language: "schinese" });
    });

    it("leaves the locale out when the command does not give one", () => {
      expect(parsed("gameid:730 price").locale).toBeUndefined();
    });

    it("does not take the value for part of the game name", () => {
      expect(parsed("gamename:hades price lang:english").target).toEqual({ type: "name", name: "hades" });
    });

    it("refuses an unknown language or country with an example", () => {
      expect(parseCommand("gameid:730 price lang:klingon")).toMatchObject({ error: expect.stringContaining("lang:english") });
      expect(parseCommand("gameid:730 price country:ZZ")).toMatchObject({ error: expect.stringContaining("country:US") });
    });
  });

  describe("variants of an action", () => {
    it("reads reviews:total and 'reviews total' alike", () => {
      expect(parsed("gameid:1091500 reviews:total").option).toBe("total");
      expect(parsed("gameid:1091500 reviews total").option).toBe("total");
      expect(parsed("gameid:1091500 avis pourcentage").option).toBe("percent");
      expect(parsed("gameid:1091500 reviews:label").option).toBe("label");
    });

    it("recognises the variants Steam can no longer serve, so they get a clear answer", () => {
      expect(parsed("gameid:1091500 reviews:positive").option).toBe("positive");
      expect(parsed("gameid:1091500 reviews negatifs").option).toBe("negative");
    });

    it("has no variant by default, and keeps a game named like a variant intact", () => {
      expect(parsed("gameid:1091500 reviews").option).toBeUndefined();
      expect(parsed("gamename:total war reviews").target).toEqual({ type: "name", name: "total war" });
    });

    it("refuses an unknown variant, or a variant on an action that has none", () => {
      expect(parseCommand("gameid:1 reviews:wat")).toMatchObject({ error: expect.stringContaining("total, percent, label") });
      expect(parseCommand("gameid:1 price:total")).toMatchObject({ error: expect.stringContaining("pas de variantes") });
    });
  });

  it("knows the new commands and their aliases", () => {
    expect(parsed("gameid:1 tags").action.name).toBe("tags");
    expect(parsed("gameid:1 promo").action.name).toBe("discount");
    expect(parsed("gameid:1 remise").action.name).toBe("discount");
    expect(parsed("gameid:1 sortie").action.name).toBe("release");
  });
});
