import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchJson, fetchRetry, readJson } from "@/lib/infra/http";

afterEach(() => {
  vi.unstubAllGlobals();
});

/** Replaces fetch by a queue of answers (an Error entry makes the call fail like a network error). */
function stubFetch(...answers: Array<Response | Error>) {
  const mock = vi.fn(async () => {
    const next = answers.shift();
    if (!next) throw new Error("unexpected extra call");
    if (next instanceof Error) throw next;
    return next;
  });
  vi.stubGlobal("fetch", mock);
  return mock;
}

const ok = (body = "{}") => new Response(body, { status: 200 });
const status = (code: number, headers: Record<string, string> = {}) => new Response("", { status: code, headers });
const FAST = { retryDelayMs: 1 };

describe("fetchRetry", () => {
  it("returns a successful answer at once", async () => {
    const fetchMock = stubFetch(ok());
    expect((await fetchRetry("https://x.test", FAST)).status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("identifies the application with a User-Agent", async () => {
    const fetchMock = stubFetch(ok());
    await fetchRetry("https://x.test", FAST);
    const init = (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect(new Headers(init.headers).get("User-Agent")).toMatch(/^SteamSyncNotion\/\d+\.\d+\.\d+/);
  });

  it("waits for Retry-After after a 429, reports it, then succeeds", async () => {
    const fetchMock = stubFetch(status(429, { "retry-after": "0" }), ok());
    const onRateLimit = vi.fn();
    expect((await fetchRetry("https://x.test", { ...FAST, onRateLimit })).status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(onRateLimit).toHaveBeenCalledTimes(1);
  });

  it("retries a server error", async () => {
    const fetchMock = stubFetch(status(503), ok());
    expect((await fetchRetry("https://x.test", FAST)).status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("gives back the last answer once the attempts are used up", async () => {
    const fetchMock = stubFetch(status(500), status(500), status(502));
    expect((await fetchRetry("https://x.test", { ...FAST, retries: 2 })).status).toBe(502);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("does not retry a client error", async () => {
    const fetchMock = stubFetch(status(404));
    expect((await fetchRetry("https://x.test", FAST)).status).toBe(404);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("retries a network error, and throws it when it keeps happening", async () => {
    stubFetch(new Error("reset"), ok());
    expect((await fetchRetry("https://x.test", FAST)).status).toBe(200);

    stubFetch(new Error("down"), new Error("down"));
    await expect(fetchRetry("https://x.test", { ...FAST, retries: 1 })).rejects.toThrow("down");
  });
});

describe("readJson and fetchJson", () => {
  it("parses a JSON body", async () => {
    expect(await readJson<{ a: number }>(ok('{"a":1}'))).toEqual({ a: 1 });
  });

  it("gives null for an HTML page served with a 200, an empty body or invalid JSON", async () => {
    expect(await readJson(ok("<html>Too many requests</html>"))).toBeNull();
    expect(await readJson(ok(""))).toBeNull();
    expect(await readJson(ok("{not json"))).toBeNull();
  });

  it("fetchJson gives null on an error status or a network failure", async () => {
    stubFetch(status(404));
    expect(await fetchJson("https://x.test", { retries: 0 })).toBeNull();
    stubFetch(new Error("down"));
    expect(await fetchJson("https://x.test", { retries: 0 })).toBeNull();
  });
});
