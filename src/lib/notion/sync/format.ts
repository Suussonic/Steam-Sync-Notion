/**
 * Small formatting helpers shared by the sync modules.
 */

/** Month names and abbreviations (French and English) without accents or dots, as written by Steam; index = month. */
const MONTH_NAMES = [
  "janvier janv jan january",
  "fevrier fevr fev feb february",
  "mars mar march",
  "avril avr apr april",
  "mai may",
  "juin jun june",
  "juillet juil jul july",
  "aout aou aug august",
  "septembre sept sep september",
  "octobre oct october",
  "novembre nov november",
  "decembre dec december",
];
const MONTHS = new Map<string, number>(
  MONTH_NAMES.flatMap((names, month) => names.split(" ").map((name) => [name, month] as const))
);

/** Display names of the Store categories; untranslated "#category_..." keys returned by Steam are dropped. */
export function categoryNames(categories: Array<{ description: string }> | undefined, limit = 20): string[] {
  return (categories ?? [])
    .map((c) => c.description)
    .filter((name) => name && !name.startsWith("#"))
    .slice(0, limit);
}

/** YYYY-MM-DD of a calendar date, or null when it does not exist (31 February, year out of range...). */
function calendarDate(year: number, month: number, day: number): string | null {
  if (year < 1950 || year > 2200) return null;
  const date = new Date(Date.UTC(year, month, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month || date.getUTCDate() !== day) return null;
  return date.toISOString().split("T")[0];
}

/**
 * Parses a Steam date string to ISO YYYY-MM-DD, or null when it is not a real date.
 * Accepted shapes (English and French): "13 Mar, 2023", "Mar 13, 2023", "8 mai 2026", "Mar 2023", "2023".
 * The result never depends on the server time zone. A missing day is the 1st of the month and a
 * bare year is 31 December, so a game announced for "2027" is never shown as already released.
 * Placeholders such as "To be announced" or "Q1 2027" give null.
 */
export function parseSteamDate(dateStr: string): string | null {
  const text = dateStr?.trim();
  if (!text) return null;

  const iso = /^(\d{4})-(\d{2})-(\d{2})(?:$|T)/.exec(text);
  if (iso) return calendarDate(+iso[1], +iso[2] - 1, +iso[3]);

  let year: number | undefined;
  let month: number | undefined;
  let day: number | undefined;
  for (const raw of text.split(/[\s,]+/)) {
    const token = raw.normalize("NFD").replace(/[\u0300-\u036f.]/g, "").toLowerCase();
    if (!token) continue;
    if (/^\d{4}$/.test(token) && year === undefined) year = +token;
    else if (/^\d{1,2}(er)?$/.test(token) && day === undefined) day = parseInt(token, 10);
    else if (MONTHS.has(token) && month === undefined) month = MONTHS.get(token);
    else return null;
  }

  if (year === undefined) return null;
  if (month === undefined) return day === undefined ? calendarDate(year, 11, 31) : null;
  return calendarDate(year, month, day ?? 1);
}

/** Whole days from `today` (UTC calendar day) to an ISO date; negative once the date has passed. */
export function daysUntil(isoDate: string, today: Date = new Date()): number {
  const [year, month, day] = isoDate.split("-").map(Number);
  const todayUtc = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  return Math.round((Date.UTC(year, month - 1, day) - todayUtc) / 86_400_000);
}

/**
 * Release columns of a game row. A released game fills "Date de sortie" and clears "Sortie prévue";
 * a game that is not out yet fills "Sortie prévue" and "Jours avant sortie" (the countdown, refreshed
 * by every synchronisation), so the two are never mixed up.
 */
export function releaseDateProperties(
  release: { coming_soon: boolean; date: string } | undefined,
  today: Date = new Date()
): Record<string, { date: { start: string } | null } | { number: number | null }> {
  const parsed = release ? parseSteamDate(release.date) : null;
  if (!release || !parsed) return {};
  if (!release.coming_soon) {
    return {
      "Date de sortie": { date: { start: parsed } },
      "Sortie prévue": { date: null },
      "Jours avant sortie": { number: null },
    };
  }
  // A date already behind us on a game still "coming soon" is a delay Steam has not updated: no countdown
  const days = daysUntil(parsed, today);
  return {
    "Sortie prévue": { date: { start: parsed } },
    "Jours avant sortie": { number: days >= 0 ? days : null },
  };
}
