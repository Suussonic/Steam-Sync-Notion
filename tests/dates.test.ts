import { afterEach, describe, expect, it } from "vitest";
import { daysUntil, parseSteamDate, releaseDateProperties } from "@/lib/notion/sync/format";

const ORIGINAL_TZ = process.env.TZ;
afterEach(() => {
  if (ORIGINAL_TZ === undefined) delete process.env.TZ;
  else process.env.TZ = ORIGINAL_TZ;
});

const CASES: Array<[input: string, expected: string | null]> = [
  ["13 Mar, 2023", "2023-03-13"],
  ["Mar 13, 2023", "2023-03-13"],
  ["Mar 2023", "2023-03-01"],
  ["March 2023", "2023-03-01"],
  ["May 8, 2026", "2026-05-08"],
  ["8 mai 2026", "2026-05-08"],
  ["8 mai, 2026", "2026-05-08"],
  ["mai 2026", "2026-05-01"],
  ["8 févr. 2026", "2026-02-08"],
  ["8 sept. 2025", "2025-09-08"],
  ["1er août 2024", "2024-08-01"],
  ["2023", "2023-12-31"],
  ["2026-05-08", "2026-05-08"],
  ["2026-05-08T10:00:00Z", "2026-05-08"],
];

const NOT_DATES = ["31 Feb, 2023", "To be announced", "Coming soon", "Q1 2027", "2027 T1", "13 Mar", "constructor", ""];

describe("parseSteamDate", () => {
  // Each zone must give the same answer: a server in Paris used to shift dates back by one day
  describe.each(["Europe/Paris", "UTC", "America/Los_Angeles"])("with TZ=%s", (zone) => {
    it.each(CASES)("reads %j as %s", (input, expected) => {
      process.env.TZ = zone;
      expect(parseSteamDate(input)).toBe(expected);
    });
  });

  it.each(NOT_DATES)("refuses %j instead of inventing a date", (input) => {
    expect(parseSteamDate(input)).toBeNull();
  });
});

describe("releaseDateProperties", () => {
  const today = new Date("2026-12-01T20:00:00Z");

  it("puts a coming game in 'Sortie prévue' with its countdown, and not in 'Date de sortie'", () => {
    expect(releaseDateProperties({ coming_soon: true, date: "Mar 2027" }, today)).toEqual({
      "Sortie prévue": { date: { start: "2027-03-01" } },
      "Jours avant sortie": { number: 90 },
    });
  });

  it("puts a released game in 'Date de sortie' and clears the reminder columns", () => {
    expect(releaseDateProperties({ coming_soon: false, date: "13 Mar, 2023" }, today)).toEqual({
      "Date de sortie": { date: { start: "2023-03-13" } },
      "Sortie prévue": { date: null },
      "Jours avant sortie": { number: null },
    });
  });

  it("gives no countdown for a date already behind us on a game still 'coming soon'", () => {
    expect(releaseDateProperties({ coming_soon: true, date: "1 Nov, 2026" }, today)["Jours avant sortie"]).toEqual({ number: null });
  });

  it("writes nothing for a date that cannot be read", () => {
    expect(releaseDateProperties({ coming_soon: true, date: "To be announced" }, today)).toEqual({});
    expect(releaseDateProperties(undefined, today)).toEqual({});
  });
});

describe("daysUntil", () => {
  it.each(["Europe/Paris", "UTC", "America/Los_Angeles"])("counts calendar days the same way with TZ=%s", (zone) => {
    process.env.TZ = zone;
    const today = new Date("2026-12-01T23:30:00Z");
    expect(daysUntil("2026-12-01", today)).toBe(0);
    expect(daysUntil("2026-12-02", today)).toBe(1);
    expect(daysUntil("2027-03-01", today)).toBe(90);
    expect(daysUntil("2026-11-30", today)).toBe(-1);
  });
});
