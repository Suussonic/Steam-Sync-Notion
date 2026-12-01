/**
 * Steam command engine — the logic behind `/steam gameid:5 header`,
 * `/steam gamename:cyberpunk icon`, etc.
 *
 * Pure server-side module: it parses a command line and returns a structured
 * result that the HTTP API, the Notion "Commandes" database and the dashboard
 * console all render in their own way.
 */

import { cached, MINUTE } from "@/lib/infra/cache";
import {
  getAppDetails,
  getBadgeAssetInfoBatch,
  getBadgeIconCdnUrl,
  getCommunityItemsForGame,
  getCurrentPlayerCount,
  getGameAchievementSchema,
  getGameBadge,
  getGlobalAchievementPercentages,
  getInventoryItems,
  getMarketPrices,
  getOwnedGames,
  getPersonaStateLabel,
  getPlayerAchievements,
  getPlayerBadges,
  getPlayerBans,
  getPlayerSummaries,
  getPointShopItems,
  getRecentlyPlayedGames,
  getSteamLevel,
  getFriendCount,
  getStorePage,
  minutesToHours,
  getSteamNews,
  type AppDetails,
} from "@/lib/steam/api";
import { deckCompatibilityLabel, getStoreItem, searchStoreGames, type StoreItem } from "@/lib/steam/store";
import { getTagNames } from "@/lib/steam/tags";
import { resolveGameImage, type ImageKind } from "@/lib/steam/images";
import { SteamQuotaError } from "@/lib/steam/quota";
import { DEFAULT_STORE_LOCALE, STORE_COUNTRIES, STORE_LANGUAGES, type StoreLocale } from "@/lib/config/store-locale";
import { daysUntil, parseSteamDate } from "@/lib/notion/sync/format";

// ─── Types ────────────────────────────────────────────────────────────────────

export type CommandGroup = "image" | "game" | "user" | "meta";

export interface CommandDefinition {
  name: string;
  aliases: string[];
  group: CommandGroup;
  description: string;
  /** Example written the way a user would type it. */
  example: string;
}

export interface CommandField {
  label: string;
  value: string;
}

/** One entry of a list result: a card, a badge, an achievement, a Points Shop item… */
export interface CommandItem {
  name: string;
  imageUrl?: string;
  description?: string;
  /** Short facts shown under the name (rate, price, level…). */
  details?: string[];
  /** Section the item belongs to (rarity, item kind…). */
  group?: string;
  url?: string;
}

export interface CommandResult {
  ok: boolean;
  /** Normalised command, e.g. "gameid:1091500 header". */
  command: string;
  kind: "image" | "text" | "help" | "error";
  title: string;
  appId?: number;
  imageUrl?: string;
  imageUrls?: string[];
  url?: string;
  text?: string;
  fields?: CommandField[];
  /** Long lists (cards, achievements…) with an image per entry. */
  items?: CommandItem[];
  /** "gallery" = large images in a grid (cards, badges); "list" = one line per entry with a small icon. */
  layout?: "gallery" | "list";
  error?: string;
}

export interface CommandContext {
  /** SteamID64 of the logged-in user — used by `me`, `playtime`, and personal achievements. */
  steamId?: string;
  /** Language and country of the Steam data, from the user's settings. `lang:` and `country:` in a command override it. */
  locale?: StoreLocale;
}

// ─── Command catalogue ────────────────────────────────────────────────────────

export const COMMANDS: readonly CommandDefinition[] = [
  // Images
  { name: "header", aliases: ["banner", "banniere"], group: "image", description: "Image d'en-tête du jeu (460×215)", example: "gameid:1091500 header" },
  { name: "capsule", aliases: ["capsule-medium"], group: "image", description: "Capsule moyenne (616×353)", example: "gamename:cyberpunk capsule" },
  { name: "capsule-small", aliases: ["small", "capsule_small"], group: "image", description: "Petite capsule (231×87)", example: "gameid:730 capsule-small" },
  { name: "hero", aliases: ["wide"], group: "image", description: "Grande bannière de la bibliothèque (1920×620)", example: "gamename:hades hero" },
  { name: "portrait", aliases: ["cover", "poster", "library", "jaquette"], group: "image", description: "Jaquette verticale (600×900)", example: "gameid:292030 portrait" },
  { name: "logo", aliases: [], group: "image", description: "Logo transparent du jeu", example: "gamename:\"elden ring\" logo" },
  { name: "background", aliases: ["bg", "wallpaper", "fond"], group: "image", description: "Fond de la page Store", example: "gameid:1245620 background" },
  { name: "icon", aliases: ["icone"], group: "image", description: "Icône du jeu (celle de la bibliothèque)", example: "gamename:cyberpunk icon" },
  { name: "screenshot", aliases: ["capture"], group: "image", description: "Une capture d'écran — screenshot:N pour choisir laquelle", example: "gameid:1091500 screenshot:2" },
  { name: "screenshots", aliases: ["captures", "gallery", "galerie"], group: "image", description: "Plusieurs captures d'écran (4 par défaut, 12 max)", example: "gamename:hades screenshots 6" },
  // Game info
  { name: "info", aliases: ["summary", "resume"], group: "game", description: "Fiche complète du jeu", example: "gamename:cyberpunk info" },
  { name: "name", aliases: ["nom", "title"], group: "game", description: "Nom officiel du jeu", example: "gameid:570 name" },
  { name: "description", aliases: ["desc"], group: "game", description: "Description courte du jeu", example: "gamename:portal description" },
  { name: "price", aliases: ["prix"], group: "game", description: "Prix actuel (et remise)", example: "gamename:cyberpunk price" },
  { name: "players", aliases: ["joueurs", "ccu", "online"], group: "game", description: "Joueurs connectés en ce moment", example: "gameid:730 players" },
  { name: "developer", aliases: ["dev", "developpeur"], group: "game", description: "Studio de développement", example: "gamename:hades developer" },
  { name: "publisher", aliases: ["editeur"], group: "game", description: "Éditeur du jeu", example: "gamename:hades publisher" },
  { name: "release", aliases: ["date", "sortie"], group: "game", description: "Date de sortie, avec le compte à rebours d'un jeu à venir", example: "gamename:hades release" },
  { name: "reviews", aliases: ["avis", "rating", "note"], group: "game", description: "Évaluations des joueurs — reviews:total, reviews:percent ou reviews:label pour une seule valeur", example: "gameid:1091500 reviews:total" },
  { name: "metacritic", aliases: ["meta"], group: "game", description: "Score Metacritic", example: "gamename:\"elden ring\" metacritic" },
  { name: "platforms", aliases: ["plateformes", "os"], group: "game", description: "Plateformes supportées", example: "gameid:730 platforms" },
  { name: "genres", aliases: ["genre"], group: "game", description: "Genres du jeu", example: "gamename:hades genres" },
  { name: "features", aliases: ["categories", "categorie"], group: "game", description: "Fonctionnalités Steam (multijoueur, manette…)", example: "gamename:portal features" },
  { name: "deck", aliases: ["steamdeck"], group: "game", description: "Compatibilité Steam Deck et ce qu'elle signifie", example: "gamename:hades deck" },
  { name: "tags", aliases: ["tag", "etiquettes"], group: "game", description: "Tags Steam du jeu, du plus populaire au moins populaire", example: "gamename:hades tags" },
  { name: "discount", aliases: ["promo", "promotion", "remise", "solde"], group: "game", description: "Promotion en cours : remise, prix avant et après, fin de l'offre", example: "gamename:cyberpunk discount" },
  { name: "dlc", aliases: [], group: "game", description: "Nombre de DLC et liens", example: "gamename:cyberpunk dlc" },
  { name: "achievements", aliases: ["succes", "trophees"], group: "game", description: "Tous les succès : image, nom, description, taux d'obtention, catégorie (rareté) — et ta progression", example: "gameid:1091500 achievements" },
  { name: "cards", aliases: ["cartes"], group: "game", description: "Toutes les cartes à échanger (normales + foil) avec image et cote du Marché", example: "gamename:hades cards" },
  { name: "badges", aliases: ["badge"], group: "game", description: "Badge du jeu (niveau, XP, image) — ou tous tes badges avec « me badges »", example: "gamename:hades badges" },
  { name: "inventory", aliases: ["inventaire", "pointshop", "shop", "boutique"], group: "game", description: "Articles de la boutique de points du jeu — ou ton inventaire avec « me inventory »", example: "gamename:hades inventory" },
  { name: "news", aliases: ["actus", "actualites"], group: "game", description: "Dernières actualités du jeu", example: "gamename:hades news" },
  { name: "trailer", aliases: ["video"], group: "game", description: "Lien vers la bande-annonce", example: "gamename:cyberpunk trailer" },
  { name: "link", aliases: ["store", "url", "steam"], group: "game", description: "Lien de la page Store", example: "gamename:hades link" },
  { name: "steamdb", aliases: [], group: "game", description: "Lien SteamDB", example: "gameid:730 steamdb" },
  { name: "community", aliases: ["communaute", "hub"], group: "game", description: "Lien du hub communautaire", example: "gameid:730 community" },
  { name: "playtime", aliases: ["temps", "heures"], group: "game", description: "Ton temps de jeu (connexion Steam requise)", example: "gamename:hades playtime" },
  // User
  { name: "profile", aliases: ["profil"], group: "user", description: "Profil Steam (niveau, jeux, statut)", example: "me profile" },
  { name: "avatar", aliases: [], group: "user", description: "Avatar Steam", example: "me avatar" },
  { name: "level", aliases: ["niveau"], group: "user", description: "Niveau Steam", example: "me level" },
  { name: "games", aliases: ["jeux", "library", "bibliotheque"], group: "user", description: "Taille de la bibliothèque et heures totales", example: "me games" },
  { name: "recent", aliases: ["recents"], group: "user", description: "Jeux joués ces 2 dernières semaines", example: "me recent" },
  { name: "friends", aliases: ["amis"], group: "user", description: "Nombre d'amis", example: "me friends" },
  { name: "bans", aliases: ["vac"], group: "user", description: "Statut VAC / bans", example: "me bans" },
  // Meta
  { name: "help", aliases: ["aide", "commands", "commandes"], group: "meta", description: "Liste de toutes les commandes", example: "help" },
];

const ACTION_BY_NAME = new Map<string, CommandDefinition>();
for (const def of COMMANDS) {
  ACTION_BY_NAME.set(def.name, def);
  for (const alias of def.aliases) ACTION_BY_NAME.set(alias, def);
}

const IMAGE_ACTION_KIND: Record<string, ImageKind> = {
  header: "header",
  capsule: "capsule",
  "capsule-small": "capsule-small",
  hero: "hero",
  portrait: "portrait",
  logo: "logo",
  background: "background",
  icon: "icon",
};

// ─── Parsing ──────────────────────────────────────────────────────────────────

export type CommandTarget =
  | { type: "app"; appId: number }
  | { type: "name"; name: string }
  | { type: "user"; steamId?: string };

export interface ParsedCommand {
  target?: CommandTarget;
  action: CommandDefinition;
  /** Numeric argument, e.g. the N of `screenshot:N` / `screenshots N`. */
  count?: number;
  /** Variant of the action, e.g. "total" in `reviews:total` (see ACTION_OPTIONS). */
  option?: string;
  /** Language and/or country given in the command (`lang:english`, `country:US`). */
  locale?: Partial<StoreLocale>;
}

const TARGET_KEYS: Record<string, "app" | "name" | "user"> = {
  gameid: "app", appid: "app", id: "app",
  gamename: "name", game: "name", name: "name", jeu: "name", nom: "name",
  steamid: "user", user: "user", profile: "user", profil: "user",
};

const LOCALE_KEYS: Record<string, keyof StoreLocale> = {
  lang: "language", langue: "language", language: "language",
  country: "country", pays: "country",
};

/** Two-letter language codes, accepted next to the Steam language names. */
const LANGUAGE_CODES: Record<string, string> = {
  fr: "french", en: "english", de: "german", es: "spanish", it: "italian", pt: "portuguese", br: "brazilian",
  nl: "dutch", pl: "polish", ru: "russian", tr: "turkish", ja: "japanese", ko: "koreana", zh: "schinese",
};

function resolveLocaleValue(field: keyof StoreLocale, value: string): string | undefined {
  if (field === "country") {
    const country = value.toUpperCase();
    return STORE_COUNTRIES.some((c) => c.value === country) ? country : undefined;
  }
  const language = LANGUAGE_CODES[value.toLowerCase()] ?? value.toLowerCase();
  return STORE_LANGUAGES.some((l) => l.value === language) ? language : undefined;
}

/** Variants an action accepts (`reviews:total` or `reviews total`), by the word the user may type. */
const ACTION_OPTIONS: Record<string, Record<string, string>> = {
  reviews: {
    total: "total", count: "total", nombre: "total",
    percent: "percent", pourcent: "percent", pourcentage: "percent", "%": "percent",
    label: "label", libelle: "label", sentiment: "label",
    positive: "positive", positifs: "positive", negative: "negative", negatifs: "negative",
  },
};

function tokenize(input: string): string[] {
  const tokens: string[] = [];
  const re = /(?:[^\s"]+:)?"[^"]*"|\S+/g;
  for (const match of input.match(re) ?? []) {
    tokens.push(match.replace(/"/g, ""));
  }
  return tokens;
}

function actionOf(token: string): CommandDefinition | undefined {
  return ACTION_BY_NAME.get(token.toLowerCase());
}

/** Parses `/steam gameid:5 header`, `gamename:"half life" icon`, `me profile`… */
export function parseCommand(input: string): ParsedCommand | { error: string } {
  const tokens = tokenize(input.trim()).filter((t, i) => !(i === 0 && /^\/?steam$/i.test(t)));
  if (tokens.length === 0) return { error: "Commande vide. Exemple : gamename:cyberpunk header" };

  let target: CommandTarget | undefined;
  let action: CommandDefinition | undefined;
  let count: number | undefined;
  let rawOption: string | undefined;
  let locale: Partial<StoreLocale> | undefined;
  const nameParts: string[] = [];
  let collectingName = false;

  for (const token of tokens) {
    const colon = token.indexOf(":");
    const key = colon > 0 ? token.slice(0, colon).toLowerCase() : "";
    const value = colon > 0 ? token.slice(colon + 1) : "";

    const localeField = key ? LOCALE_KEYS[key] : undefined;
    if (localeField) {
      const resolved = resolveLocaleValue(localeField, value);
      if (!resolved) {
        return {
          error:
            localeField === "language"
              ? `Langue inconnue : "${value}". Exemples : lang:english, lang:fr, lang:german.`
              : `Pays inconnu : "${value}". Exemples : country:US, country:fr, country:GB.`,
        };
      }
      locale = { ...locale, [localeField]: resolved };
      collectingName = false;
      continue;
    }

    if (key && TARGET_KEYS[key]) {
      collectingName = false;
      const kind = TARGET_KEYS[key];
      if (kind === "app") {
        const appId = Number(value);
        if (!Number.isInteger(appId) || appId <= 0) return { error: `ID de jeu invalide : "${value}"` };
        target = { type: "app", appId };
      } else if (kind === "name") {
        nameParts.length = 0;
        if (value) nameParts.push(value);
        collectingName = true;
      } else {
        target = { type: "user", steamId: /^\d{17}$/.test(value) ? value : undefined };
      }
      continue;
    }

    const lower = token.toLowerCase();
    if (key && actionOf(key)) {
      // action:argument — e.g. screenshot:3 or reviews:total
      action = actionOf(key);
      const n = Number(value);
      if (Number.isInteger(n) && n > 0) count = n;
      else if (value) rawOption = value.toLowerCase();
      collectingName = false;
      continue;
    }
    if (actionOf(lower) && !(collectingName && nameParts.length === 0)) {
      action = actionOf(lower);
      collectingName = false;
      continue;
    }
    if (/^(me|moi)$/.test(lower)) {
      target = { type: "user" };
      continue;
    }
    if (/^\d+$/.test(token)) {
      if (action?.name === "screenshots" || action?.name === "screenshot") count = Number(token);
      else if (!target && !collectingName) target = { type: "app", appId: Number(token) };
      continue;
    }
    // A word after an action that has variants is that variant ("reviews total"), not part of the name
    if (action && ACTION_OPTIONS[action.name]?.[lower] && !collectingName) {
      rawOption = lower;
      continue;
    }
    // Any other bare word belongs to the game name ("gamename:half life 2" or "cyberpunk header")
    nameParts.push(token);
    collectingName = true;
  }

  if (nameParts.length > 0 && !target) target = { type: "name", name: nameParts.join(" ") };

  if (!action) {
    action = target?.type === "user" ? ACTION_BY_NAME.get("profile") : ACTION_BY_NAME.get("info");
  }
  if (!action) return { error: "Commande inconnue." };
  if (!target && action.group !== "meta") {
    return { error: "Indique un jeu : gameid:<id> ou gamename:<nom> (ou « me » pour ton profil)." };
  }

  let option: string | undefined;
  if (rawOption) {
    const variants = ACTION_OPTIONS[action.name];
    option = variants?.[rawOption];
    if (!option) {
      const known = variants ? [...new Set(Object.values(variants))].join(", ") : "";
      return { error: variants ? `Variante inconnue « ${rawOption} » pour ${action.name} (${known}).` : `« ${action.name} » n'a pas de variantes.` };
    }
  }
  return { target, action, count, option, locale };
}

// ─── Execution ────────────────────────────────────────────────────────────────

class CommandError extends Error {}

/** Long lists are capped so they fit in a Notion request and stay readable. */
const MAX_LIST_ITEMS = 100;

/** Achievement "category": how rare it is, from the world unlock rate. */
const RARITY_ORDER = ["Légendaire", "Très rare", "Rare", "Peu commun", "Commun"];

function rarityOf(pct: number): string {
  if (pct >= 50) return "Commun";
  if (pct >= 20) return "Peu commun";
  if (pct >= 10) return "Rare";
  if (pct >= 5) return "Très rare";
  return "Légendaire";
}

/** Commands that work with a game *or* with a user ("me badges"). */
const GAME_OR_USER = new Set(["badges", "inventory"]);

function formatTarget(target?: CommandTarget): string {
  if (!target) return "";
  if (target.type === "app") return `gameid:${target.appId}`;
  if (target.type === "name") return `gamename:${/\s/.test(target.name) ? `"${target.name}"` : target.name}`;
  return target.steamId ? `steamid:${target.steamId}` : "me";
}

function fail(command: string, message: string, title = "Erreur"): CommandResult {
  return { ok: false, command, kind: "error", title, error: message };
}

async function resolveAppId(target: CommandTarget, locale: StoreLocale): Promise<number> {
  if (target.type === "app") return target.appId;
  if (target.type !== "name") throw new CommandError("Cette commande demande un jeu.");
  const hits = await searchStoreGames(target.name, 1, locale);
  if (hits.length === 0) throw new CommandError(`Aucun jeu trouvé pour « ${target.name} ».`);
  return hits[0].appid;
}

function reviewsOf(item: StoreItem | null): string | undefined {
  if (!item?.reviews) return undefined;
  const { label, percentPositive, count } = item.reviews;
  return `${label} — ${percentPositive}% positives (${count.toLocaleString("fr-FR")} avis)`;
}

const DECK_MEANING: Record<number, string> = {
  3: "entièrement fonctionnel sur le Steam Deck",
  2: "jouable, avec quelques réglages ou limitations",
  1: "non pris en charge par le Steam Deck",
  0: "pas encore évalué par Valve",
};

const longDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** "aujourd'hui", "demain" or "dans 12 jours". */
export function countdownLabel(days: number): string {
  if (days <= 0) return "aujourd'hui";
  return days === 1 ? "demain" : `dans ${days} jours`;
}

function priceOf(item: StoreItem | null, details: AppDetails | null): string {
  if (item?.isFree || details?.is_free) return "Gratuit";
  const price = details?.price_overview;
  if (price) {
    return price.discount_percent > 0
      ? `${price.final_formatted} (-${price.discount_percent}% — avant ${price.initial_formatted})`
      : price.final_formatted;
  }
  if (item?.priceFormatted) {
    return item.discountPct ? `${item.priceFormatted} (-${item.discountPct}%)` : item.priceFormatted;
  }
  return "Prix indisponible";
}

function platformsOf(item: StoreItem | null, details: AppDetails | null): string {
  const p = details?.platforms ?? item?.platforms;
  if (!p) return "Inconnu";
  const list = [p.windows && "Windows", p.mac && "macOS", p.linux && "Linux"].filter(Boolean);
  return list.length > 0 ? (list as string[]).join(", ") : "Inconnu";
}

/** Release date in words; a game that is not out yet also gets its countdown. */
export function releaseOf(item: StoreItem | null, details: AppDetails | null, today: Date = new Date()): string {
  const release = details?.release_date;
  const iso = release
    ? parseSteamDate(release.date)
    : item?.releaseTimestamp
      ? new Date(item.releaseTimestamp * 1000).toISOString().split("T")[0]
      : null;
  const comingSoon = release ? release.coming_soon : (item?.releaseTimestamp ?? 0) * 1000 > today.getTime();

  if (!iso) {
    if (!release) return "Date inconnue";
    return comingSoon ? `Bientôt — ${release.date || "date inconnue"}` : release.date || "Date inconnue";
  }
  if (!comingSoon) return longDate(iso);
  const days = daysUntil(iso, today);
  return days >= 0 ? `Bientôt — ${longDate(iso)} (${countdownLabel(days)})` : `Bientôt — ${longDate(iso)}`;
}

async function ownedGames(steamId: string) {
  return cached(`owned-games:${steamId}`, 5 * MINUTE, () => getOwnedGames(steamId), { persist: false });
}

function requireSteamId(target: CommandTarget | undefined, ctx: CommandContext): string {
  const requested = target?.type === "user" ? target.steamId : undefined;
  // Personal data is only read for the signed-in account, on that user's request (Steam Web API terms)
  if (requested && requested !== ctx.steamId) {
    throw new CommandError("Seules les données du compte Steam connecté sont accessibles.");
  }
  if (!ctx.steamId) throw new CommandError("Connecte-toi avec Steam pour utiliser cette commande.");
  return ctx.steamId;
}

async function runGameCommand(
  parsed: ParsedCommand,
  command: string,
  ctx: CommandContext
): Promise<CommandResult> {
  const locale: StoreLocale = { ...(ctx.locale ?? DEFAULT_STORE_LOCALE), ...parsed.locale };
  const appId = await resolveAppId(parsed.target!, locale);
  const { action } = parsed;
  const base = { command, appId };

  // ── Images ──
  if (action.group === "image") {
    if (action.name === "screenshot" || action.name === "screenshots") {
      const [item, details] = await Promise.all([getStoreItem(appId, locale), getAppDetails(appId, locale)]);
      const shots = item?.screenshots.length
        ? item.screenshots
        : (details?.screenshots ?? []).map((s) => s.path_full);
      if (shots.length === 0) return fail(command, "Aucune capture d'écran disponible pour ce jeu.");
      const title = details?.name ?? item?.name ?? `App ${appId}`;
      if (action.name === "screenshot") {
        const index = Math.min(Math.max(parsed.count ?? 1, 1), shots.length);
        return { ...base, ok: true, kind: "image", title: `${title} — capture ${index}/${shots.length}`, imageUrl: shots[index - 1] };
      }
      const wanted = Math.min(Math.max(parsed.count ?? 4, 1), 12);
      const urls = shots.slice(0, wanted);
      return { ...base, ok: true, kind: "image", title: `${title} — ${urls.length} captures`, imageUrl: urls[0], imageUrls: urls };
    }

    const kind = IMAGE_ACTION_KIND[action.name];
    const item = await getStoreItem(appId, locale).catch(() => null);
    const url = await resolveGameImage(appId, kind, { storeItem: item });
    if (!url) {
      return fail(command, item ? `Ce jeu n'a pas d'image « ${action.name} ».` : `Jeu introuvable (appid ${appId}).`);
    }
    return { ...base, ok: true, kind: "image", title: `${item?.name ?? `App ${appId}`} — ${action.name}`, imageUrl: url };
  }

  // ── Info ──
  const [item, details] = await Promise.all([
    getStoreItem(appId, locale).catch(() => null),
    getAppDetails(appId, locale).catch(() => null),
  ]);
  if (!item && !details) return fail(command, `Jeu introuvable (appid ${appId}).`);
  const name = details?.name ?? item?.name ?? `App ${appId}`;
  const storeUrl = getStorePage(appId);
  const text = (value: string, url?: string): CommandResult =>
    ({ ...base, ok: true, kind: "text", title: name, text: value, url });

  switch (action.name) {
    case "name":
      return text(name, storeUrl);
    case "description": {
      const desc = details?.short_description ?? item?.shortDescription;
      return desc ? text(desc, storeUrl) : fail(command, "Aucune description disponible.");
    }
    case "price":
      return text(priceOf(item, details), storeUrl);
    case "players": {
      const count = await getCurrentPlayerCount(appId);
      return text(count > 0 ? `${count.toLocaleString("fr-FR")} joueurs en ligne` : "Aucun joueur détecté", storeUrl);
    }
    case "developer": {
      const devs = details?.developers ?? item?.developers ?? [];
      return devs.length ? text(devs.join(", ")) : fail(command, "Développeur inconnu.");
    }
    case "publisher": {
      const pubs = details?.publishers ?? item?.publishers ?? [];
      return pubs.length ? text(pubs.join(", ")) : fail(command, "Éditeur inconnu.");
    }
    case "release":
      return text(releaseOf(item, details));
    case "reviews": {
      if (!item?.reviews) return fail(command, "Pas encore d'évaluations.");
      const { count, percentPositive, label } = item.reviews;
      const reviewsUrl = `${storeUrl}#app_reviews_hash`;
      switch (parsed.option) {
        case "total":
          return text(String(count), reviewsUrl);
        case "percent":
          return text(`${percentPositive} %`, reviewsUrl);
        case "label":
          return text(label ? label.charAt(0).toUpperCase() + label.slice(1) : "Inconnu", reviewsUrl);
        case "positive":
        case "negative":
          return fail(
            command,
            "Le nombre exact d'avis positifs et négatifs n'est plus fourni par Steam. Utilise reviews:total, reviews:percent ou reviews:label."
          );
        default:
          return text(reviewsOf(item)!, reviewsUrl);
      }
    }
    case "metacritic": {
      const meta = details?.metacritic;
      return meta ? text(`${meta.score}/100`, meta.url) : fail(command, "Pas de score Metacritic pour ce jeu.");
    }
    case "platforms":
      return text(platformsOf(item, details));
    case "genres": {
      const genres = (details?.genres ?? []).map((g) => g.description);
      return genres.length ? text(genres.join(", ")) : fail(command, "Genres indisponibles pour ce jeu.");
    }
    case "features": {
      const cats = (details?.categories ?? []).map((c) => c.description);
      return cats.length ? text(cats.join(" · ")) : fail(command, "Fonctionnalités indisponibles pour ce jeu.");
    }
    case "deck": {
      const category = item?.deckCategory ?? 0;
      return text(`${deckCompatibilityLabel(category)} : ${DECK_MEANING[category] ?? DECK_MEANING[0]}`, storeUrl);
    }
    case "tags": {
      if (!item?.tagIds.length) return fail(command, "Aucun tag disponible pour ce jeu.");
      const names = await getTagNames(locale.language);
      const tags = item.tagIds.map((id) => names.get(id)).filter((tag): tag is string => !!tag);
      return tags.length > 0 ? text(tags.join(" · "), storeUrl) : fail(command, "Les noms des tags n'ont pas pu être chargés.");
    }
    case "discount": {
      if (item?.isFree || details?.is_free) return text("Gratuit : pas de prix, donc pas de promotion.", storeUrl);
      const price = details?.price_overview;
      const percent = price?.discount_percent ?? item?.discountPct ?? 0;
      if (percent <= 0) return text(`Pas de promotion en ce moment. Prix : ${priceOf(item, details)}`, storeUrl);

      const now = price?.final_formatted ?? item?.priceFormatted ?? "Prix indisponible";
      const before = price?.initial_formatted ?? item?.priceInitialFormatted ?? "Prix indisponible";
      const fields: CommandField[] = [
        { label: "Remise", value: `-${percent} %` },
        { label: "Prix actuel", value: now },
        { label: "Prix initial", value: before },
      ];
      if (item?.discountEndTimestamp) {
        const end = new Date(item.discountEndTimestamp * 1000).toISOString().split("T")[0];
        fields.push({ label: "Fin de la promotion", value: `${longDate(end)} (${countdownLabel(daysUntil(end))})` });
      }
      return { ...text(`-${percent} % : ${now} au lieu de ${before}`, storeUrl), fields };
    }
    case "dlc": {
      const count = details?.dlc?.length ?? 0;
      return text(count > 0 ? `${count} DLC` : "Aucun DLC", `${storeUrl}#game_area_dlc_list`);
    }
    case "link":
      return text(storeUrl, storeUrl);
    case "steamdb":
      return text(`https://steamdb.info/app/${appId}/`, `https://steamdb.info/app/${appId}/`);
    case "community":
      return text(`https://steamcommunity.com/app/${appId}`, `https://steamcommunity.com/app/${appId}`);
    case "trailer": {
      const movie = details?.movies?.[0];
      // Steam now serves trailers as HLS/DASH; the short "microtrailer.mp4" sits next to them and plays anywhere
      const stream = movie?.hls_h264 ?? movie?.dash_h264;
      const preview = stream
        ? `${stream.split("?")[0].split("/").slice(0, -1).join("/")}/microtrailer.mp4`
        : (movie?.mp4?.max ?? movie?.webm?.max);
      if (!movie || !preview) return fail(command, "Aucune bande-annonce disponible.");
      return {
        ...text(`${movie.name}\n${preview}`, preview),
        imageUrl: movie.thumbnail,
        fields: stream ? [{ label: "Version complète (HLS)", value: stream }] : undefined,
      };
    }
    case "news": {
      const news = await getSteamNews(appId, 3);
      if (news.length === 0) return fail(command, "Aucune actualité récente.");
      return {
        ...text(news.map((n) => `• ${n.title}`).join("\n"), news[0].url),
        fields: news.map((n) => ({ label: new Date(n.date * 1000).toLocaleDateString("fr-FR"), value: `${n.title} — ${n.url}` })),
      };
    }
    case "achievements": {
      const [schema, percents, mine] = await Promise.all([
        getGameAchievementSchema(appId),
        getGlobalAchievementPercentages(appId),
        ctx.steamId ? getPlayerAchievements(ctx.steamId, appId) : Promise.resolve([]),
      ]);
      const keys = Object.keys(schema).length > 0 ? Object.keys(schema) : Object.keys(percents);
      if (keys.length === 0) return fail(command, "Ce jeu n'a pas de succès.");

      const mineByKey = new Map(mine.map((a) => [a.apiname, a]));
      const list = keys.map((key) => {
        const def = schema[key];
        const pct = percents[key] ?? 0;
        const player = mineByKey.get(key);
        return { key, def, pct, rarity: rarityOf(pct), hidden: def?.hidden === 1, achieved: player?.achieved === 1, unlocktime: player?.unlocktime ?? 0 };
      });
      // Rarest first, grouped by rarity category
      list.sort((a, b) => RARITY_ORDER.indexOf(a.rarity) - RARITY_ORDER.indexOf(b.rarity) || a.pct - b.pct);

      const items: CommandItem[] = list.slice(0, MAX_LIST_ITEMS).map(({ key, def, pct, rarity, hidden, achieved, unlocktime }) => ({
        name: def?.displayName ?? key,
        imageUrl: (achieved ? def?.icon : def?.icongray || def?.icon) || undefined,
        description: def?.description || (hidden ? "Succès caché" : undefined),
        group: rarity,
        details: [
          `Taux d'obtention : ${pct.toFixed(1)} %`,
          `Catégorie : ${rarity}${hidden ? " · Caché" : ""}`,
          ...(mine.length > 0
            ? [achieved ? `Débloqué${unlocktime > 0 ? ` le ${new Date(unlocktime * 1000).toLocaleDateString("fr-FR")}` : ""}` : "Verrouillé"]
            : []),
        ],
      }));

      const fields: CommandField[] = RARITY_ORDER
        .map((rarity) => ({ rarity, count: list.filter((a) => a.rarity === rarity).length }))
        .filter((r) => r.count > 0)
        .map((r) => ({ label: r.rarity, value: `${r.count} succès` }));
      const unlockedCount = list.filter((a) => a.achieved).length;
      const progress = mine.length > 0 ? `Ta progression : ${unlockedCount}/${list.length} (${Math.round((unlockedCount / list.length) * 100)} %)\n` : "";
      const more = list.length > MAX_LIST_ITEMS ? `\n(${MAX_LIST_ITEMS} premiers sur ${list.length})` : "";
      return {
        ...text(`${progress}${list.length} succès${more}`, `https://steamcommunity.com/stats/${appId}/achievements`),
        title: `${name} — succès`,
        fields,
        items,
        layout: "list",
      };
    }
    case "cards": {
      const steamId = requireSteamId(parsed.target, ctx);
      const cards = (await getCommunityItemsForGame(appId, steamId)).filter((i) => i.type === "card" || i.type === "foil_card");
      if (cards.length === 0) return fail(command, "Ce jeu n'a pas de cartes à échanger.");
      // Market prices are rate-limited: only the first ones get a "cote"
      const prices = await getMarketPrices(cards.slice(0, 16).map((c) => c.market_hash_name));
      const items: CommandItem[] = cards.map((c) => ({
        name: c.name,
        imageUrl: c.image_url,
        group: c.type === "foil_card" ? "Cartes Foil" : "Cartes",
        details: [prices.has(c.market_hash_name) ? `Cote : ${prices.get(c.market_hash_name)}` : "Cote : non disponible"],
        url: c.market_url,
      }));
      const foil = cards.filter((c) => c.type === "foil_card").length;
      return {
        ...text(`${cards.length - foil} cartes + ${foil} foil`, `https://steamcommunity.com/profiles/${steamId}/gamecards/${appId}`),
        title: `${name} — cartes à échanger`,
        items,
        layout: "gallery",
      };
    }
    case "badges": {
      const steamId = requireSteamId(parsed.target, ctx);
      const [normal, foil] = await Promise.all([getGameBadge(steamId, appId, false), getGameBadge(steamId, appId, true)]);
      const owned = [
        { badge: normal, group: "Badge" },
        { badge: foil, group: "Badge Foil" },
      ].filter((b) => b.badge?.title);
      const items: CommandItem[] = owned.map(({ badge, group }) => ({
        name: badge!.title,
        imageUrl: badge!.icon,
        group,
        details: [`Niveau ${badge!.level}`, `${badge!.xp} XP`, ...(badge!.unlocked ? [badge!.unlocked.replace(/^Unlocked /, "Obtenu le ")] : [])],
      }));
      // Steam only shows the image of the level you reached, so the ladder is listed as text
      const fields: CommandField[] = [1, 2, 3, 4, 5].map((level) => ({ label: `Niveau ${level}`, value: `${level * 100} XP au total` }));
      return {
        ...text(
          items.length > 0 ? `${items.length} badge(s) obtenu(s)` : "Pas encore de badge pour ce jeu : crafte-le avec ses cartes.",
          `https://steamcommunity.com/profiles/${steamId}/gamecards/${appId}`
        ),
        title: `${name} — badges`,
        fields,
        items,
        layout: "gallery",
      };
    }
    case "inventory": {
      const shop = await getPointShopItems(appId);
      if (shop.length === 0) return fail(command, "Ce jeu n'a pas d'articles dans la boutique de points.");
      const items: CommandItem[] = shop.slice(0, MAX_LIST_ITEMS).map((i) => ({
        name: i.name,
        imageUrl: i.image,
        group: i.type,
        details: [`${i.cost.toLocaleString("fr-FR")} points`, ...(i.animated ? ["Animé"] : [])],
      }));
      const more = shop.length > MAX_LIST_ITEMS ? `\n(${MAX_LIST_ITEMS} premiers sur ${shop.length})` : "";
      return {
        ...text(`${shop.length} article(s) dans la boutique de points${more}`, `https://store.steampowered.com/points/shop/app/${appId}`),
        title: `${name} — boutique de points`,
        items,
        layout: "gallery",
      };
    }
    case "playtime": {
      const steamId = requireSteamId(parsed.target, ctx);
      const mine = (await ownedGames(steamId)).find((g) => g.appid === appId);
      if (!mine) return fail(command, "Ce jeu n'est pas dans ta bibliothèque (ou elle est privée).");
      const twoWeeks = mine.playtime_2weeks ? ` — ${minutesToHours(mine.playtime_2weeks)} h ces 2 dernières semaines` : "";
      return text(`${minutesToHours(mine.playtime_forever)} h au total${twoWeeks}`);
    }
    case "info":
    default: {
      const fields: CommandField[] = [
        { label: "Prix", value: priceOf(item, details) },
        { label: "Sortie", value: releaseOf(item, details) },
      ];
      const devs = details?.developers ?? item?.developers ?? [];
      if (devs.length) fields.push({ label: "Développeur", value: devs.join(", ") });
      const pubs = details?.publishers ?? item?.publishers ?? [];
      if (pubs.length) fields.push({ label: "Éditeur", value: pubs.join(", ") });
      const genres = (details?.genres ?? []).map((g) => g.description);
      if (genres.length) fields.push({ label: "Genres", value: genres.join(", ") });
      const reviews = reviewsOf(item);
      if (reviews) fields.push({ label: "Avis", value: reviews });
      if (details?.metacritic) fields.push({ label: "Metacritic", value: `${details.metacritic.score}/100` });
      fields.push({ label: "Plateformes", value: platformsOf(item, details) });
      const imageUrl = await resolveGameImage(appId, "header", { storeItem: item });
      return {
        ...base,
        ok: true,
        kind: "text",
        title: name,
        text: details?.short_description ?? item?.shortDescription,
        fields,
        imageUrl: imageUrl ?? undefined,
        url: storeUrl,
      };
    }
  }
}

async function runUserCommand(
  parsed: ParsedCommand,
  command: string,
  ctx: CommandContext
): Promise<CommandResult> {
  const steamId = requireSteamId(parsed.target, ctx);
  const [player] = await getPlayerSummaries([steamId]);
  if (!player) return fail(command, "Profil Steam introuvable.");
  const base = { command, title: player.personaname, url: player.profileurl };

  switch (parsed.action.name) {
    case "avatar":
      return { ...base, ok: true, kind: "image", imageUrl: player.avatarfull };
    case "level": {
      const level = await getSteamLevel(steamId);
      return { ...base, ok: true, kind: "text", text: `Niveau ${level}`, imageUrl: player.avatarfull };
    }
    case "games": {
      const games = await ownedGames(steamId);
      if (games.length === 0) return fail(command, "Bibliothèque vide ou privée.");
      const hours = minutesToHours(games.reduce((sum, g) => sum + g.playtime_forever, 0));
      const never = games.filter((g) => g.playtime_forever === 0).length;
      return {
        ...base, ok: true, kind: "text",
        text: `${games.length} jeux — ${hours.toLocaleString("fr-FR")} h jouées — ${never} jamais lancés`,
        imageUrl: player.avatarfull,
      };
    }
    case "recent": {
      const recent = await getRecentlyPlayedGames(steamId);
      if (recent.length === 0) return fail(command, "Aucun jeu joué récemment (ou profil privé).");
      return {
        ...base, ok: true, kind: "text",
        text: recent.slice(0, 5).map((g) => `• ${g.name} — ${minutesToHours(g.playtime_2weeks)} h`).join("\n"),
        fields: recent.slice(0, 5).map((g) => ({ label: g.name, value: `${minutesToHours(g.playtime_2weeks)} h (2 semaines)` })),
        imageUrl: player.avatarfull,
      };
    }
    case "friends": {
      const count = await getFriendCount(steamId);
      return count < 0
        ? fail(command, "Liste d'amis privée.")
        : { ...base, ok: true, kind: "text", text: `${count} amis`, imageUrl: player.avatarfull };
    }
    case "bans": {
      const bans = await getPlayerBans(steamId);
      if (!bans) return fail(command, "Statut des bans indisponible.");
      const clean = !bans.VACBanned && !bans.CommunityBanned && bans.NumberOfGameBans === 0;
      return {
        ...base, ok: true, kind: "text",
        text: clean ? "Aucun ban" : `VAC : ${bans.NumberOfVACBans} · Bans de jeu : ${bans.NumberOfGameBans} · Communauté : ${bans.CommunityBanned ? "oui" : "non"}`,
        imageUrl: player.avatarfull,
      };
    }
    case "badges": {
      const data = await getPlayerBadges(steamId);
      if (!data || data.badges.length === 0) return fail(command, "Aucun badge (ou profil privé).");
      const games = await ownedGames(steamId).catch(() => []);
      const gameNames = new Map(games.map((g) => [g.appid, g.name]));
      const shown = [...data.badges].sort((a, b) => b.level - a.level || b.xp - a.xp).slice(0, MAX_LIST_ITEMS);
      const assets = await getBadgeAssetInfoBatch(shown.map((b) => b.communityitemid).filter((id): id is string => !!id));
      const items: CommandItem[] = shown.map((b) => {
        const info = b.communityitemid ? assets.get(b.communityitemid) : undefined;
        const iconHash = info?.icon_url || info?.icon_url_large;
        return {
          name: info?.name ?? (b.appid ? `Badge ${gameNames.get(b.appid) ?? `jeu ${b.appid}`}` : `Badge système ${b.badgeid}`),
          imageUrl: iconHash ? getBadgeIconCdnUrl(iconHash) : undefined,
          group: b.appid ? "Badges de jeu" : "Badges système",
          details: [
            `Niveau ${b.level}`,
            `${b.xp} XP`,
            ...((b.border_color ?? 0) > 0 ? ["Foil"] : []),
            ...(b.completion_time ? [`Obtenu le ${new Date(b.completion_time * 1000).toLocaleDateString("fr-FR")}`] : []),
          ],
        };
      });
      return {
        ...base, ok: true, kind: "text",
        text: `Niveau Steam ${data.player_level} — ${data.player_xp.toLocaleString("fr-FR")} XP — ${data.badges.length} badges`,
        items,
        layout: "gallery",
      };
    }
    case "inventory": {
      const inventory = await getInventoryItems(steamId);
      if (inventory.length === 0) return fail(command, "Inventaire vide ou privé.");
      const bySource = new Map<string, number>();
      for (const i of inventory) {
        const source = i.source ?? "Autre";
        bySource.set(source, (bySource.get(source) ?? 0) + 1);
      }
      return {
        ...base, ok: true, kind: "text",
        text: `${inventory.length} objets`,
        fields: [...bySource].map(([label, count]) => ({ label, value: `${count} objets` })),
        items: inventory.slice(0, MAX_LIST_ITEMS).map((i) => ({
          name: i.name,
          imageUrl: i.icon_url,
          group: i.source ?? "Autre",
          details: [i.type, ...(i.marketable ? ["Échangeable sur le Marché"] : [])],
        })),
        layout: "gallery",
      };
    }
    case "profile":
    default: {
      const [level, games] = await Promise.all([getSteamLevel(steamId), ownedGames(steamId)]);
      const fields: CommandField[] = [
        { label: "Statut", value: getPersonaStateLabel(player.personastate) },
        { label: "Niveau", value: String(level) },
      ];
      if (games.length > 0) {
        fields.push({ label: "Jeux", value: String(games.length) });
        fields.push({
          label: "Heures jouées",
          value: `${minutesToHours(games.reduce((s, g) => s + g.playtime_forever, 0)).toLocaleString("fr-FR")} h`,
        });
      }
      if (player.loccountrycode) fields.push({ label: "Pays", value: player.loccountrycode });
      if (player.timecreated) {
        fields.push({ label: "Membre depuis", value: new Date(player.timecreated * 1000).toLocaleDateString("fr-FR") });
      }
      return { ...base, ok: true, kind: "text", fields, imageUrl: player.avatarfull };
    }
  }
}

function helpResult(command: string): CommandResult {
  const groups: Array<[CommandGroup, string]> = [
    ["image", "Images"],
    ["game", "Informations sur un jeu"],
    ["user", "Profil Steam"],
  ];
  const fields: CommandField[] = [];
  for (const [group, label] of groups) {
    for (const def of COMMANDS.filter((c) => c.group === group)) {
      fields.push({ label: `${label} · ${def.name}`, value: `${def.description} — ex. /steam ${def.example}` });
    }
  }
  return {
    ok: true,
    command,
    kind: "help",
    title: "Commandes Steam",
    text: "Syntaxe : /steam gameid:<id> <commande> ou /steam gamename:<nom> <commande>. Pour ton profil : /steam me <commande>. Ajoute lang:english ou country:US pour changer la langue ou le pays des données Steam (noms, prix, tags) le temps d'une commande.",
    fields,
  };
}

/** Parses and runs one command line. Never throws — errors come back as `{ ok: false }`. */
export async function runCommand(input: string, ctx: CommandContext = {}): Promise<CommandResult> {
  const parsed = parseCommand(input);
  if ("error" in parsed) return fail(input.trim(), parsed.error);

  const command = [
    formatTarget(parsed.target),
    parsed.option ? `${parsed.action.name}:${parsed.option}` : parsed.action.name,
    parsed.locale?.language ? `lang:${parsed.locale.language}` : "",
    parsed.locale?.country ? `country:${parsed.locale.country}` : "",
  ]
    .filter(Boolean)
    .join(" ");
  try {
    if (parsed.action.group === "meta") return helpResult(command);
    if (parsed.action.group === "user" || parsed.target?.type === "user") {
      if (parsed.action.group !== "user" && !GAME_OR_USER.has(parsed.action.name)) {
        return fail(command, `« ${parsed.action.name} » s'utilise avec un jeu : gameid:<id> ${parsed.action.name}.`);
      }
      return await runUserCommand(parsed, command, ctx);
    }
    return await runGameCommand(parsed, command, ctx);
  } catch (err) {
    const known = err instanceof CommandError || err instanceof SteamQuotaError;
    return fail(command, known ? err.message : "Impossible de joindre Steam, réessaie dans un instant.");
  }
}
