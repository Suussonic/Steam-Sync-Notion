import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SyncOptions, SyncResult } from "@/lib/notion/sync";
import { DEFAULT_NOTION_SYNC_CONFIG } from "@/lib/config/sync-config";
import { isCronAuthorized, isCronConfigured } from "@/lib/auth/cron";
import { SYNC_ID_FIELDS, idsFromResult, idsFromSession, optionsFromIds } from "@/lib/notion/schedule/sync-ids";
import {
  deleteScheduledSync,
  getScheduledSync,
  listScheduledSyncs,
  refreshScheduledSync,
  saveScheduledSync,
  type ScheduledSync,
} from "@/lib/notion/schedule/store";
import { MIN_INTERVAL_MS, isDue, runDueScheduledSyncs } from "@/lib/notion/schedule/run";
import { finishSync, tryStartSync } from "@/lib/notion/sync/running";

/** A key-value store in memory, standing in for the file or KV store. */
const memory = new Map<string, string>();
vi.mock("@/lib/infra/store", () => ({
  getStore: () => ({
    get: async (key: string) => memory.get(key) ?? null,
    set: async (key: string, value: string) => void memory.set(key, value),
    del: async (key: string) => void memory.delete(key),
  }),
}));
vi.mock("@/lib/infra/logger", () => ({ syncLog: vi.fn() }));

process.env.SESSION_SECRET = "test-secret-with-at-least-32-characters!!";

beforeEach(() => memory.clear());

const profile = { steamid: "1", personaname: "Test", avatarfull: "", profileurl: "", personastate: 1 };

function entry(workspaceId: string, overrides: Partial<ScheduledSync> = {}): ScheduledSync {
  return {
    workspaceId,
    notionToken: `secret_token_${workspaceId}`,
    steamId: `7656119800000000${workspaceId}`,
    steamProfile: profile,
    config: DEFAULT_NOTION_SYNC_CONFIG,
    ids: { pageId: "page-1" },
    enabledAt: "2026-12-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("cron authorisation", () => {
  const secret = "a-long-enough-cron-secret";

  it("requires a secret of at least 16 characters", () => {
    expect(isCronConfigured(undefined)).toBe(false);
    expect(isCronConfigured("short")).toBe(false);
    expect(isCronConfigured(secret)).toBe(true);
  });

  it("accepts only the exact bearer token", () => {
    expect(isCronAuthorized(`Bearer ${secret}`, secret)).toBe(true);
    expect(isCronAuthorized(`Bearer ${secret}x`, secret)).toBe(false);
    expect(isCronAuthorized(secret, secret)).toBe(false);
    expect(isCronAuthorized(null, secret)).toBe(false);
  });

  it("refuses everything when no secret is configured, even an empty bearer", () => {
    expect(isCronAuthorized("Bearer ", undefined)).toBe(false);
    expect(isCronAuthorized("Bearer undefined", undefined)).toBe(false);
    expect(isCronAuthorized("Bearer short", "short")).toBe(false);
  });
});

describe("sync identifiers", () => {
  it("round-trips every identifier between the session, the options and a result", () => {
    const session = Object.fromEntries(SYNC_ID_FIELDS.map((f) => [f.session, `${f.result}-id`]));
    const ids = idsFromSession(session);
    expect(Object.keys(ids)).toHaveLength(SYNC_ID_FIELDS.length);

    const options = optionsFromIds(ids) as Record<string, string>;
    for (const field of SYNC_ID_FIELDS) expect(options[field.option]).toBe(`${field.result}-id`);

    const result = { success: true, ...ids } as SyncResult;
    expect(idsFromResult(result)).toEqual(ids);
  });

  it("uses each key once and ignores empty values", () => {
    for (const key of ["result", "session", "option"] as const) {
      expect(new Set(SYNC_ID_FIELDS.map((f) => f[key])).size).toBe(SYNC_ID_FIELDS.length);
    }
    expect(idsFromSession({ notionSyncPageId: "", notionLibraryDbId: undefined })).toEqual({});
    expect(optionsFromIds({ pageId: undefined })).toEqual({});
  });
});

describe("scheduled sync store", () => {
  it("stores the Notion token encrypted, and gives it back", async () => {
    await saveScheduledSync(entry("1"));
    const raw = memory.get("scheduled-sync:1")!;
    expect(raw).not.toContain("secret_token_1");
    expect((await getScheduledSync("1"))?.notionToken).toBe("secret_token_1");
  });

  it("lists the accounts that opted in, and forgets the ones that opted out", async () => {
    await saveScheduledSync(entry("1"));
    await saveScheduledSync(entry("2"));
    await saveScheduledSync(entry("2")); // saving twice must not list it twice
    expect((await listScheduledSyncs()).map((e) => e.workspaceId)).toEqual(["1", "2"]);

    await deleteScheduledSync("1");
    expect((await listScheduledSyncs()).map((e) => e.workspaceId)).toEqual(["2"]);
    expect(memory.has("scheduled-sync:1")).toBe(false);
  });

  it("skips a record it cannot decrypt instead of failing", async () => {
    await saveScheduledSync(entry("1"));
    await saveScheduledSync(entry("2"));
    memory.set("scheduled-sync:1", "{broken");
    expect((await listScheduledSyncs()).map((e) => e.workspaceId)).toEqual(["2"]);
  });

  it("refreshes an opted-in record with new settings and identifiers, and ignores the others", async () => {
    await saveScheduledSync(entry("1", { ids: { pageId: "page-1", libraryDbId: "lib-1" } }));
    await refreshScheduledSync("1", { notionToken: "new_token", ids: { libraryDbId: "lib-2", statsDbId: "stats-1" } });
    const refreshed = await getScheduledSync("1");
    expect(refreshed?.notionToken).toBe("new_token");
    expect(refreshed?.ids).toEqual({ pageId: "page-1", libraryDbId: "lib-2", statsDbId: "stats-1" });

    await refreshScheduledSync("unknown", { notionToken: "x" });
    expect(await getScheduledSync("unknown")).toBeNull();
  });
});

describe("isDue", () => {
  const now = Date.parse("2026-12-02T04:00:00.000Z");

  it("is due when it never ran or its last run did not finish", () => {
    expect(isDue(entry("1"), now)).toBe(true);
    expect(isDue(entry("1", { lastOutcome: "partial", lastRunAt: new Date(now - 1000).toISOString() }), now)).toBe(true);
    expect(isDue(entry("1", { lastOutcome: "error" }), now)).toBe(true);
  });

  it("waits for the interval after a complete run", () => {
    const ran = (agoMs: number) => entry("1", { lastOutcome: "success", lastRunAt: new Date(now - agoMs).toISOString() });
    expect(isDue(ran(60 * 60 * 1000), now)).toBe(false);
    expect(isDue(ran(MIN_INTERVAL_MS), now)).toBe(true);
  });
});

describe("runDueScheduledSyncs", () => {
  const ok = (extra: Partial<SyncResult> = {}) => ({ success: true, pageId: "page-1", libraryDbId: "lib-new", ...extra }) as SyncResult;

  it("runs the due accounts with their settings, their identifiers and a deadline", async () => {
    await saveScheduledSync(entry("1"));
    const sync = vi.fn(async (options: SyncOptions) => ({ ...ok(), steamId: options.steamId }) as SyncResult);

    const summary = await runDueScheduledSyncs({ budgetMs: 100_000, now: () => 1_000_000, sync });

    const options = sync.mock.calls[0][0];
    expect(options).toMatchObject({
      notionToken: "secret_token_1",
      steamId: "76561198000000001",
      existingPageId: "page-1",
      deadline: 1_100_000,
    });
    expect(options.config).toEqual(DEFAULT_NOTION_SYNC_CONFIG);
    expect(summary).toEqual({ accounts: 1, due: 1, succeeded: 1, partial: 0, failed: 0, postponed: 0 });
  });

  it("records a complete run: new identifiers, date, and nothing to repeat for a while", async () => {
    await saveScheduledSync(entry("1"));
    await runDueScheduledSyncs({ budgetMs: 100_000, now: () => Date.parse("2026-12-02T04:00:00Z"), sync: async () => ok() });

    const saved = (await getScheduledSync("1"))!;
    expect(saved.ids).toEqual({ pageId: "page-1", libraryDbId: "lib-new" });
    expect(saved.lastOutcome).toBe("success");
    expect(saved.lastRunAt).toBe("2026-12-02T04:00:00.000Z");
    expect(isDue(saved, Date.parse("2026-12-02T10:00:00Z"))).toBe(false);
  });

  it("keeps a run that ran out of time due, so the next call resumes it", async () => {
    await saveScheduledSync(entry("1"));
    const summary = await runDueScheduledSyncs({ budgetMs: 100_000, sync: async () => ok({ partial: true }) });

    const saved = (await getScheduledSync("1"))!;
    expect(summary.partial).toBe(1);
    expect(saved.lastOutcome).toBe("partial");
    expect(saved.lastRunAt).toBeUndefined();
    expect(saved.ids.libraryDbId).toBe("lib-new"); // what was created is kept
    expect(isDue(saved, Date.now())).toBe(true);
  });

  it("records a failure, whether the sync reports it or throws, and carries on with the next account", async () => {
    await saveScheduledSync(entry("1"));
    await saveScheduledSync(entry("2"));
    const sync = vi
      .fn()
      .mockResolvedValueOnce({ success: false, error: "Notion indisponible" })
      .mockResolvedValueOnce(ok());

    const summary = await runDueScheduledSyncs({ budgetMs: 100_000, sync });
    expect(summary).toMatchObject({ failed: 1, succeeded: 1 });
    expect((await getScheduledSync("1"))).toMatchObject({ lastOutcome: "error", lastError: "Notion indisponible" });

    await saveScheduledSync(entry("3"));
    const thrown = await runDueScheduledSyncs({
      budgetMs: 100_000,
      sync: async () => {
        throw new Error("boom");
      },
    });
    expect(thrown.failed).toBe(2); // account 1 (failed earlier, so still due) and account 3
    expect((await getScheduledSync("3"))).toMatchObject({ lastOutcome: "error", lastError: "boom" });
  });

  it("skips an account that is not due", async () => {
    const now = Date.parse("2026-12-02T04:00:00Z");
    await saveScheduledSync(entry("1", { lastOutcome: "success", lastRunAt: new Date(now - 3_600_000).toISOString() }));
    const sync = vi.fn(async () => ok());
    const summary = await runDueScheduledSyncs({ budgetMs: 100_000, now: () => now, sync });
    expect(sync).not.toHaveBeenCalled();
    expect(summary).toMatchObject({ accounts: 1, due: 0 });
  });

  it("serves the account waiting longest first, and postpones the rest when time runs short", async () => {
    await saveScheduledSync(entry("1", { lastAttemptAt: "2026-12-01T10:00:00.000Z" }));
    await saveScheduledSync(entry("2", { lastAttemptAt: "2026-11-30T10:00:00.000Z" }));
    await saveScheduledSync(entry("3"));

    let clock = 0;
    const order: string[] = [];
    const sync = async (options: SyncOptions) => {
      order.push(options.steamId);
      clock += 80_000; // each run uses most of the budget
      return ok();
    };
    const summary = await runDueScheduledSyncs({ budgetMs: 100_000, now: () => clock, sync });

    expect(order).toEqual(["76561198000000003"]); // never ran: first
    expect(summary).toMatchObject({ succeeded: 1, postponed: 2 });
  });

  it("postpones an account whose synchronisation is already running", async () => {
    await saveScheduledSync(entry("1"));
    tryStartSync("76561198000000001");
    try {
      const sync = vi.fn(async () => ok());
      const summary = await runDueScheduledSyncs({ budgetMs: 100_000, sync });
      expect(sync).not.toHaveBeenCalled();
      expect(summary.postponed).toBe(1);
    } finally {
      finishSync("76561198000000001");
    }
  });

  it("does not bring back an account that opted out during its run", async () => {
    await saveScheduledSync(entry("1"));
    await runDueScheduledSyncs({
      budgetMs: 100_000,
      sync: async () => {
        await deleteScheduledSync("1"); // the user turned the option off while it was running
        return ok();
      },
    });
    expect(await getScheduledSync("1")).toBeNull();
    expect(await listScheduledSyncs()).toEqual([]);
  });

  it("writes the result onto the latest settings, not the ones the run started with", async () => {
    await saveScheduledSync(entry("1"));
    await runDueScheduledSyncs({
      budgetMs: 100_000,
      sync: async () => {
        await refreshScheduledSync("1", { notionToken: "token_changed_meanwhile" });
        return ok();
      },
    });
    expect((await getScheduledSync("1"))?.notionToken).toBe("token_changed_meanwhile");
  });

  it("releases the account lock after the run, even when it fails", async () => {
    await saveScheduledSync(entry("1"));
    await runDueScheduledSyncs({
      budgetMs: 100_000,
      sync: async () => {
        throw new Error("boom");
      },
    });
    expect(tryStartSync("76561198000000001")).toBe(true);
    finishSync("76561198000000001");
  });
});
