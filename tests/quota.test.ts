import { beforeEach, describe, expect, it, vi } from "vitest";

/** A shared counter store standing in for Upstash Redis, and the other instances' calls. */
const shared = { total: 0, incrBy: vi.fn() as ReturnType<typeof vi.fn>, available: true };

vi.mock("@/lib/infra/store", () => ({
  getStore: () => (shared.available ? { incrBy: shared.incrBy } : {}),
}));
vi.mock("@/lib/infra/logger", () => ({ syncLog: vi.fn() }));

/** quota.ts keeps its counters in module state: every test starts from a fresh copy. */
async function freshQuota() {
  vi.resetModules();
  return import("@/lib/steam/quota");
}

beforeEach(() => {
  shared.total = 0;
  shared.available = true;
  shared.incrBy = vi.fn(async (_key: string, amount: number) => (shared.total += amount));
});

describe("Steam quota", () => {
  it("stops at 90 000 calls a day", async () => {
    shared.available = false;
    const { consumeSteamApiCall, SteamQuotaError, steamApiCallsToday } = await freshQuota();
    for (let i = 0; i < 90_000; i++) consumeSteamApiCall();
    expect(steamApiCallsToday()).toBe(90_000);
    expect(() => consumeSteamApiCall()).toThrow(SteamQuotaError);
  });

  it("adds the calls of the other instances when a shared counter exists", async () => {
    shared.total = 89_990; // already made by other instances today
    const { consumeSteamApiCall, SteamQuotaError } = await freshQuota();

    consumeSteamApiCall(); // the first call reports to the shared counter at once
    await vi.waitFor(() => expect(shared.incrBy).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 5)); // let the answer be recorded

    let allowed = 1;
    expect(() => {
      for (;;) {
        consumeSteamApiCall();
        allowed++;
      }
    }).toThrow(SteamQuotaError);
    expect(allowed).toBe(10); // 89 990 + 10 reaches the 90 000 limit
  });

  it("keeps counting locally when the shared store is unreachable", async () => {
    shared.incrBy = vi.fn(async () => {
      throw new Error("KV down");
    });
    const { consumeSteamApiCall, steamApiCallsToday } = await freshQuota();
    for (let i = 0; i < 120; i++) consumeSteamApiCall();
    expect(steamApiCallsToday()).toBe(120);
  });

  it("reports a day's calls under that day's key", async () => {
    const { consumeSteamApiCall } = await freshQuota();
    consumeSteamApiCall();
    await vi.waitFor(() => expect(shared.incrBy).toHaveBeenCalled());
    const [key] = shared.incrBy.mock.calls[0] as unknown as [string];
    expect(key).toBe(`steam-quota:${new Date().toISOString().slice(0, 10)}`);
  });
});
