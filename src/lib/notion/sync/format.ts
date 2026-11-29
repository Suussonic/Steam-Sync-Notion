/**
 * Small formatting helpers shared by the sync modules.
 */

const FRENCH_MONTHS: Record<string, number> = {
  janvier: 0, février: 1, mars: 2, avril: 3, mai: 4, juin: 5,
  juillet: 6, août: 7, septembre: 8, octobre: 9, novembre: 10, décembre: 11,
};

/** Display names of the Store categories; untranslated "#category_..." keys returned by Steam are dropped. */
export function categoryNames(categories: Array<{ description: string }> | undefined, limit = 20): string[] {
  return (categories ?? [])
    .map((c) => c.description)
    .filter((name) => name && !name.startsWith("#"))
    .slice(0, limit);
}

/** Parses a Steam date string ("May 8, 2026", "8 mai 2026", "2026"...) to ISO YYYY-MM-DD, or null. */
export function parseSteamDate(dateStr: string): string | null {
  if (!dateStr) return null;

  // Standard parsing handles English dates, ISO dates and bare years
  const direct = new Date(dateStr);
  if (!isNaN(direct.getTime())) return direct.toISOString().split("T")[0];

  // French formats: "8 mai 2026", "8 mai, 2026", "mai 2026"
  const parts = dateStr.toLowerCase().replace(/,/g, "").trim().split(/\s+/);
  for (const [name, month] of Object.entries(FRENCH_MONTHS)) {
    if (!parts.includes(name)) continue;
    const year = parts.find((p) => /^\d{4}$/.test(p));
    if (!year) continue;
    const day = parts.find((p) => /^\d{1,2}$/.test(p) && parseInt(p) <= 31);
    const date = new Date(parseInt(year), month, day ? parseInt(day) : 1);
    if (!isNaN(date.getTime())) return date.toISOString().split("T")[0];
  }
  return null;
}
