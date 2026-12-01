/**
 * Interface language: supported locales, how the locale of a request is chosen, and message lookup.
 * Pure code (no Next.js import) so the server, the browser and the tests can all use it.
 */

import type { MessageKey, Messages } from "@/lib/i18n/messages/fr";

export const LOCALES = ["fr", "en"] as const;
export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = "fr";

/** Cookie that stores the language picked in the interface (not sensitive, readable by the page). */
export const LOCALE_COOKIE = "ssn-lang";

/** BCP 47 tag used to format dates and numbers. */
export const LOCALE_TAGS: Record<Locale, string> = { fr: "fr-FR", en: "en-GB" };

/** Name of each language in that language, for the switcher. */
export const LOCALE_NAMES: Record<Locale, string> = { fr: "Français", en: "English" };

export const isLocale = (value: unknown): value is Locale => typeof value === "string" && (LOCALES as readonly string[]).includes(value);

/** Steam language names (the `language` of the synchronisation settings) that have an interface translation. */
const LOCALE_BY_STEAM_LANGUAGE: Record<string, Locale> = { french: "fr", english: "en" };

/** First supported language of an Accept-Language header, honouring the q weights. */
export function parseAcceptLanguage(header: string | null | undefined): Locale | undefined {
  if (!header) return undefined;
  const candidates = header
    .split(",")
    .map((part, index) => {
      const [range, ...params] = part.trim().split(";");
      const q = params.map((p) => /^\s*q=([\d.]+)\s*$/.exec(p)?.[1]).find(Boolean);
      return { tag: range.trim().toLowerCase().split("-")[0], q: q === undefined ? 1 : Number(q), index };
    })
    .filter((c) => c.tag && Number.isFinite(c.q) && c.q > 0)
    .sort((a, b) => b.q - a.q || a.index - b.index);
  return candidates.map((c) => c.tag).find(isLocale);
}

/**
 * Locale of a request: the language picked in the interface, else the language of the synchronisation
 * settings (when it has a translation), else the browser language, else French.
 */
export function resolveLocale(input: { cookie?: string; configLanguage?: string; acceptLanguage?: string | null }): Locale {
  if (isLocale(input.cookie)) return input.cookie;
  const fromConfig = input.configLanguage ? LOCALE_BY_STEAM_LANGUAGE[input.configLanguage] : undefined;
  return fromConfig ?? parseAcceptLanguage(input.acceptLanguage) ?? DEFAULT_LOCALE;
}

export type MessageParams = Record<string, string | number>;

/** Replaces each `{name}` of a template; an unknown parameter is left as written. */
export function interpolate(template: string, params?: MessageParams): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (whole, name: string) => (name in params ? String(params[name]) : whole));
}

export interface Translator {
  /** Text of a known key. */
  t: (key: MessageKey, params?: MessageParams) => string;
  /** Text of a key that may not exist (dynamic keys such as a command name); undefined when missing. */
  tOptional: (key: string, params?: MessageParams) => string | undefined;
}

export function createTranslator(messages: Messages): Translator {
  const lookup = messages as Record<string, string>;
  return {
    t: (key, params) => interpolate(messages[key], params),
    tOptional: (key, params) => (key in lookup ? interpolate(lookup[key], params) : undefined),
  };
}

export const formatDateTime = (iso: string | number | Date, locale: Locale) =>
  new Date(iso).toLocaleString(LOCALE_TAGS[locale], { dateStyle: "long", timeStyle: "short" });

export const formatTime = (date: Date, locale: Locale) => date.toLocaleTimeString(LOCALE_TAGS[locale]);

/** "France (EUR)" in the language of the interface. */
export function countryLabel(country: { value: string; label: string; currency: string }, locale: Locale): string {
  try {
    const name = new Intl.DisplayNames([LOCALE_TAGS[locale]], { type: "region" }).of(country.value);
    return `${name ?? country.label} (${country.currency})`;
  } catch {
    return country.label;
  }
}
