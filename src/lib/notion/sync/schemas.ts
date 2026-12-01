/**
 * Notion database schemas of the synchronised sections.
 * Every schema is idempotent: missing properties are added to existing databases
 * (see scaffold.ts), so extending a schema never breaks a previous sync.
 */

const NUMBER = { number: { format: "number" as const } };
const TEXT = { rich_text: {} };
const URL = { url: {} };
const DATE = { date: {} };
const CHECKBOX = { checkbox: {} };
const TAGS = { multi_select: { options: [] } };

/** A number shown as a price: the format sets the currency symbol (see STORE_COUNTRIES). */
const money = (format: string) => ({ number: { format } });

/**
 * Columns that changed name. The scaffolding renames them in place, so the values already
 * written are kept: the price column carries no currency symbol, its number format does.
 */
export const RENAMED_PROPERTIES: Readonly<Record<string, string>> = {
  "Prix (€)": "Prix",
  "Prix initial (€)": "Prix initial",
};

type Color = "default" | "gray" | "brown" | "orange" | "yellow" | "green" | "blue" | "purple" | "pink" | "red";
const select = (options: Array<[string, Color]>) => ({
  select: { options: options.map(([name, color]) => ({ name, color })) },
});

const GAMEPAD_SUPPORT = select([
  ["Complet", "green"],
  ["Partiel", "yellow"],
  ["Aucun", "gray"],
]);

const PRICING = select([
  ["Gratuit", "green"],
  ["Payant", "gray"],
  ["En promotion", "red"],
]);

const DECK_COMPATIBILITY = select([
  ["Vérifié", "green"],
  ["Jouable", "yellow"],
  ["Non pris en charge", "red"],
  ["Inconnu", "gray"],
]);

/** Steam review summary ("Très positives"...): the labels come from Steam, so no preset options. */
const REVIEW_LABEL = { select: { options: [] } };

const PLATFORMS = {
  multi_select: {
    options: [
      { name: "Windows", color: "blue" as const },
      { name: "Mac", color: "gray" as const },
      { name: "Linux", color: "orange" as const },
    ],
  },
};

export function buildLibraryDbSchema(priceFormat: string) {
  return {
    Jeu: { title: {} },
    "App ID": NUMBER,
    "Temps de jeu (h)": NUMBER,
    "Session récente (h)": NUMBER,
    "Windows (h)": NUMBER,
    "Mac (h)": NUMBER,
    "Linux (h)": NUMBER,
    "Steam Deck (h)": NUMBER,
    "Dernière session": DATE,
    "Succès débloqués": NUMBER,
    "Total succès": NUMBER,
    "% Succès": NUMBER,
    "Joueurs actuels": NUMBER,
    "Page Steam": URL,
    "Site web": URL,
    Statut: select([
      ["Jamais joué", "gray"],
      ["Lancé", "yellow"],
      ["En cours", "blue"],
      ["Joué", "green"],
      ["Complété à 100%", "purple"],
    ]),
    "Support manette": GAMEPAD_SUPPORT,
    Plateformes: {
      multi_select: {
        options: [...PLATFORMS.multi_select.options, { name: "Steam Deck", color: "default" as const }],
      },
    },
    Genres: TAGS,
    Catégories: TAGS,
    Développeur: TEXT,
    Éditeur: TEXT,
    "Date de sortie": DATE,
    "Sortie prévue": DATE,
    "Jours avant sortie": NUMBER,
    Metacritic: NUMBER,
    Recommandations: NUMBER,
    "Âge requis": NUMBER,
    Description: TEXT,
    Gratuit: CHECKBOX,
    Prix: money(priceFormat),
    "Prix initial": money(priceFormat),
    "Remise (%)": NUMBER,
    Tarification: PRICING,
    Tags: TAGS,
    "Avis (total)": NUMBER,
    "Avis positifs (%)": NUMBER,
    Évaluation: REVIEW_LABEL,
    "Compatibilité Deck": DECK_COMPATIBILITY,
    "Nombre de DLC": NUMBER,
    "Tous les DLC possédés": CHECKBOX,
    "Header (URL)": URL,
    "Capsule (URL)": URL,
    "Portrait (URL)": URL,
    Galerie: CHECKBOX,
    "Galerie v2": CHECKBOX,
    "Galerie v3": CHECKBOX,
    "Galerie v4": CHECKBOX,
    "Galerie v5": CHECKBOX,
    "DLC v3": CHECKBOX,
    "Succès v1": CHECKBOX,
    "Succès DB": TEXT,
    "Communauté v1": CHECKBOX,
    "Communauté v2": CHECKBOX,
    "Nb objets communauté": NUMBER,
    "DLC DB": TEXT,
    "Community DB": TEXT,
  };
}

export function buildAchievementsDbSchema() {
  return {
    Succès: { title: {} },
    Jeu: TEXT,
    "App ID": NUMBER,
    Description: TEXT,
    "Image (URL)": URL,
    "Débloqué le": DATE,
    "Rareté (%)": NUMBER,
    Débloqué: CHECKBOX,
  };
}

export function buildWishlistDbSchema(priceFormat: string) {
  return {
    Jeu: { title: {} },
    "App ID": NUMBER,
    "Page Steam": URL,
    "Site web": URL,
    Genres: TAGS,
    Catégories: TAGS,
    Développeur: TEXT,
    Éditeur: TEXT,
    Description: TEXT,
    Gratuit: CHECKBOX,
    Prix: money(priceFormat),
    "Prix initial": money(priceFormat),
    "Remise (%)": NUMBER,
    Tarification: PRICING,
    Tags: TAGS,
    "Avis (total)": NUMBER,
    "Avis positifs (%)": NUMBER,
    Évaluation: REVIEW_LABEL,
    "Compatibilité Deck": DECK_COMPATIBILITY,
    Metacritic: NUMBER,
    Recommandations: NUMBER,
    "Total succès": NUMBER,
    "Nombre de DLC": NUMBER,
    "Âge requis": NUMBER,
    "Date de sortie": DATE,
    "Sortie prévue": DATE,
    "Jours avant sortie": NUMBER,
    Plateformes: PLATFORMS,
    "Support manette": GAMEPAD_SUPPORT,
    "Header (URL)": URL,
    "Capsule (URL)": URL,
    Priorité: NUMBER,
    "Date d'ajout": DATE,
  };
}

export function buildFriendsDbSchema() {
  return {
    Pseudo: { title: {} },
    "Steam ID": TEXT,
    Profil: URL,
    Statut: select([
      ["En ligne", "green"],
      ["Hors ligne", "gray"],
      ["Occupé", "red"],
      ["Absent", "yellow"],
      ["Somnolent", "yellow"],
      ["Cherche à échanger", "blue"],
      ["Cherche à jouer", "blue"],
      ["Inconnu", "default"],
    ]),
    Pays: TEXT,
    "Nom réel": TEXT,
    "Dernière connexion": DATE,
    "Compte créé le": DATE,
    "Ami depuis": DATE,
  };
}

export function buildBadgesDbSchema() {
  return {
    Badge: { title: {} },
    "Badge ID": NUMBER,
    "App ID": NUMBER,
    "Page Steam": URL,
    Niveau: NUMBER,
    XP: NUMBER,
    Rareté: NUMBER,
    "Image (URL)": URL,
    Date: DATE,
    Débloqué: CHECKBOX,
    Foil: CHECKBOX,
    "Cartes ajoutées": CHECKBOX,
    Type: select([
      ["Jeu", "blue"],
      ["Système", "gray"],
      ["Événement", "purple"],
    ]),
  };
}

export function buildInventoryDbSchema() {
  return {
    Objet: { title: {} },
    Jeu: select([
      ["CS2", "yellow"],
      ["Community", "blue"],
      ["TF2", "red"],
      ["Dota 2", "purple"],
      ["Rust", "orange"],
      ["Autre", "default"],
    ]),
    Type: select([
      ["Trading Card", "blue"],
      ["Foil Trading Card", "yellow"],
      ["Background", "purple"],
      ["Emoticon", "green"],
      ["Profile Modifier", "pink"],
      ["Avatar Frame", "orange"],
      ["Mini-Profile Background", "default"],
      ["Weapon Skin", "red"],
      ["Knife", "pink"],
      ["Gloves", "brown"],
      ["Case", "gray"],
      ["Key", "yellow"],
      ["Sticker", "blue"],
      ["Agent", "green"],
      ["Graffiti", "purple"],
      ["Music Kit", "orange"],
      ["Autre", "default"],
    ]),
    Quantité: NUMBER,
    "Class ID": TEXT,
    "Image (URL)": URL,
    Échangeable: CHECKBOX,
    Vendable: CHECKBOX,
  };
}

export function buildWorkshopDbSchema() {
  return {
    Titre: { title: {} },
    "File ID": TEXT,
    "App ID": NUMBER,
    "URL Workshop": URL,
    "Preview (URL)": URL,
    Abonnements: NUMBER,
    Favoris: NUMBER,
    Vues: NUMBER,
    Tags: TAGS,
    "Créé le": DATE,
    "Mis à jour le": DATE,
  };
}

export function buildGroupsDbSchema() {
  return {
    Groupe: { title: {} },
    "Groupe ID": TEXT,
    "URL Steam": URL,
    Membres: NUMBER,
    Description: TEXT,
  };
}

export function buildStatsDbSchema() {
  return {
    Stat: { title: {} },
    Jeu: TEXT,
    "App ID": NUMBER,
    Valeur: NUMBER,
    "Mis à jour": DATE,
  };
}

export function buildCommunityItemsDbSchema() {
  return {
    Nom: { title: {} },
    Jeu: TEXT,
    "App ID": NUMBER,
    Type: select([
      ["Carte à échanger", "blue"],
      ["Carte Foil", "yellow"],
      ["Fond de profil", "purple"],
      ["Émoticône", "green"],
      ["Pack Booster", "orange"],
      ["Modificateur de profil", "pink"],
      ["Cadre d'avatar", "red"],
      ["Sticker de chat", "brown"],
      ["Mini fond de profil", "gray"],
      ["Avatar animé", "default"],
    ]),
    "Image (URL)": URL,
    "Lien Marché": URL,
    "Page Jeu": URL,
  };
}
