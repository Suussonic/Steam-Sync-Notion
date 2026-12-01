/**
 * Language and region of the Steam Store data (names, prices, tags, descriptions).
 * Plain data without server dependencies, so the settings dialog can use it too.
 */

export interface StoreLocale {
  /** Steam API language name, e.g. "french", "english", "schinese". */
  language: string;
  /** ISO 3166-1 alpha-2 country code: the Store prices games in the currency of this country. */
  country: string;
}

export const DEFAULT_STORE_LOCALE: StoreLocale = { language: "french", country: "FR" };

/** Languages accepted by the Steam Store API (`l=` and `language=` parameters), labelled in French. */
export const STORE_LANGUAGES: ReadonlyArray<{ value: string; label: string }> = [
  { value: "french", label: "Français" },
  { value: "english", label: "Anglais" },
  { value: "german", label: "Allemand" },
  { value: "spanish", label: "Espagnol (Espagne)" },
  { value: "latam", label: "Espagnol (Amérique latine)" },
  { value: "italian", label: "Italien" },
  { value: "portuguese", label: "Portugais" },
  { value: "brazilian", label: "Portugais (Brésil)" },
  { value: "dutch", label: "Néerlandais" },
  { value: "polish", label: "Polonais" },
  { value: "russian", label: "Russe" },
  { value: "turkish", label: "Turc" },
  { value: "japanese", label: "Japonais" },
  { value: "koreana", label: "Coréen" },
  { value: "schinese", label: "Chinois simplifié" },
  { value: "tchinese", label: "Chinois traditionnel" },
];

/**
 * Countries whose Steam prices are in their own currency, with the matching Notion number format.
 * Countries priced in another currency (Sweden, Denmark, Argentina...) are left out on purpose:
 * their numbers would not match the format shown in Notion.
 */
export const STORE_COUNTRIES: ReadonlyArray<{ value: string; label: string; currency: string; numberFormat: string }> = [
  { value: "FR", label: "France (EUR)", currency: "EUR", numberFormat: "euro" },
  { value: "BE", label: "Belgique (EUR)", currency: "EUR", numberFormat: "euro" },
  { value: "DE", label: "Allemagne (EUR)", currency: "EUR", numberFormat: "euro" },
  { value: "ES", label: "Espagne (EUR)", currency: "EUR", numberFormat: "euro" },
  { value: "IT", label: "Italie (EUR)", currency: "EUR", numberFormat: "euro" },
  { value: "NL", label: "Pays-Bas (EUR)", currency: "EUR", numberFormat: "euro" },
  { value: "PT", label: "Portugal (EUR)", currency: "EUR", numberFormat: "euro" },
  { value: "AT", label: "Autriche (EUR)", currency: "EUR", numberFormat: "euro" },
  { value: "IE", label: "Irlande (EUR)", currency: "EUR", numberFormat: "euro" },
  { value: "FI", label: "Finlande (EUR)", currency: "EUR", numberFormat: "euro" },
  { value: "CH", label: "Suisse (CHF)", currency: "CHF", numberFormat: "franc" },
  { value: "GB", label: "Royaume-Uni (GBP)", currency: "GBP", numberFormat: "pound" },
  { value: "US", label: "États-Unis (USD)", currency: "USD", numberFormat: "dollar" },
  { value: "CA", label: "Canada (CAD)", currency: "CAD", numberFormat: "canadian_dollar" },
  { value: "AU", label: "Australie (AUD)", currency: "AUD", numberFormat: "australian_dollar" },
  { value: "NZ", label: "Nouvelle-Zélande (NZD)", currency: "NZD", numberFormat: "new_zealand_dollar" },
  { value: "JP", label: "Japon (JPY)", currency: "JPY", numberFormat: "yen" },
  { value: "BR", label: "Brésil (BRL)", currency: "BRL", numberFormat: "real" },
  { value: "MX", label: "Mexique (MXN)", currency: "MXN", numberFormat: "mexican_peso" },
  { value: "PL", label: "Pologne (PLN)", currency: "PLN", numberFormat: "zloty" },
  { value: "NO", label: "Norvège (NOK)", currency: "NOK", numberFormat: "norwegian_krone" },
];

/** Notion number format that displays the prices of a country with the right currency. */
export function priceNumberFormat(country: string): string {
  return STORE_COUNTRIES.find((c) => c.value === country)?.numberFormat ?? "number";
}

/** Stable key of a locale, for cache entries that depend on language and prices. */
export function localeKey(locale: StoreLocale): string {
  return `${locale.language}:${locale.country}`;
}
