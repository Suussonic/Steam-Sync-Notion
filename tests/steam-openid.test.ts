import { afterEach, describe, expect, it, vi } from "vitest";
import { buildSteamLoginUrl, steamReturnTo, verifySteamCallback } from "@/lib/auth/steam-openid";

const APP = "https://app.example";
const STEAM_ID = "76561198000000001";
const RETURN_TO = steamReturnTo(APP, "state123");
const ENDPOINT = "https://steamcommunity.com/openid/login";

afterEach(() => {
  vi.unstubAllGlobals();
});

/** A well-formed assertion, as Steam sends it back; `overrides` break one field at a time. */
function assertion(overrides: Record<string, string> = {}): URLSearchParams {
  const claimed = `https://steamcommunity.com/openid/id/${STEAM_ID}`;
  return new URLSearchParams({
    "openid.ns": "http://specs.openid.net/auth/2.0",
    "openid.mode": "id_res",
    "openid.op_endpoint": ENDPOINT,
    "openid.claimed_id": claimed,
    "openid.identity": claimed,
    "openid.return_to": RETURN_TO,
    "openid.response_nonce": "2026-12-01T19:00:00Zabc",
    "openid.assoc_handle": "1234567890",
    "openid.signed": "signed,op_endpoint,claimed_id,identity,return_to,response_nonce,assoc_handle",
    "openid.sig": "c2ln",
    ...overrides,
  });
}

function steamAnswers(body: string) {
  const mock = vi.fn(async () => new Response(body, { status: 200 }));
  vi.stubGlobal("fetch", mock);
  return mock;
}

describe("verifySteamCallback", () => {
  it("accepts an assertion Steam confirms, and returns the SteamID", async () => {
    const fetchMock = steamAnswers("ns:http://specs.openid.net/auth/2.0\nis_valid:true\n");
    expect(await verifySteamCallback(assertion(), RETURN_TO)).toBe(STEAM_ID);

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(ENDPOINT);
    expect(String(init.body)).toContain("openid.mode=check_authentication");
  });

  it("refuses an assertion Steam does not confirm", async () => {
    steamAnswers("is_valid:false\n");
    expect(await verifySteamCallback(assertion(), RETURN_TO)).toBeNull();
  });

  it.each([
    ["a return_to meant for another login", { "openid.return_to": steamReturnTo(APP, "other") }],
    ["another endpoint", { "openid.op_endpoint": "https://evil.example/openid/login" }],
    ["an identity that differs from the claimed id", { "openid.identity": `https://steamcommunity.com/openid/id/76561198000000000` }],
    ["a claimed id that is not a Steam profile", { "openid.claimed_id": "https://evil.example/id/1", "openid.identity": "https://evil.example/id/1" }],
    ["a response mode other than id_res", { "openid.mode": "cancel" }],
    ["a signature that does not cover the return_to", { "openid.signed": "signed,op_endpoint,claimed_id,identity,response_nonce,assoc_handle" }],
  ])("refuses %s without even asking Steam", async (_name, overrides) => {
    const fetchMock = steamAnswers("is_valid:true\n");
    expect(await verifySteamCallback(assertion(overrides), RETURN_TO)).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses when Steam cannot be reached", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new Error("down"))));
    expect(await verifySteamCallback(assertion(), RETURN_TO)).toBeNull();
  });
});

describe("buildSteamLoginUrl", () => {
  it("carries the anti-CSRF state inside return_to", () => {
    const url = new URL(buildSteamLoginUrl(APP, "state123"));
    expect(url.origin + url.pathname).toBe(ENDPOINT);
    expect(url.searchParams.get("openid.return_to")).toBe(RETURN_TO);
    expect(url.searchParams.get("openid.realm")).toBe(APP);
  });
});
