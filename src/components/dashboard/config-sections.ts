import type { NotionSyncConfig } from "@/lib/config/sync-config";

export interface SectionInfo {
  key: keyof NotionSyncConfig;
  title: string;
  description: string;
}

/** The sections of the synchronisation, in display order (shared by the summary and the settings dialog). */
export const SYNC_SECTIONS: readonly SectionInfo[] = [
  { key: "library", title: "Bibliothèque Steam", description: "Tous tes jeux avec temps de jeu, couvertures, galerie et DLC." },
  { key: "achievements", title: "Succès", description: "Succès débloqués avec taux d'obtention mondial et date." },
  { key: "profile", title: "Profil Steam", description: "Page avec niveau, statistiques générales et bans." },
  { key: "wishlist", title: "Liste de souhaits", description: "Jeux de ta liste de souhaits, avec prix et dates de sortie." },
  { key: "friends", title: "Amis", description: "Ta liste d'amis avec profils et statuts." },
  { key: "badges", title: "Badges Steam", description: "Badges obtenus et cartes à échanger." },
  { key: "inventory", title: "Inventaire Steam", description: "Objets communautaires de ton inventaire." },
  { key: "workshop", title: "Workshop Steam", description: "Éléments que tu as publiés sur le Workshop." },
  { key: "groups", title: "Groupes Steam", description: "Groupes Steam dont tu es membre." },
  { key: "stats", title: "Statistiques in-game", description: "Statistiques détaillées des jeux récemment joués." },
  { key: "communityItems", title: "Objets de communauté", description: "Cartes, fonds de profil, émoticônes et boosters de chaque jeu." },
  { key: "commands", title: "Commandes Steam", description: "Base « Commandes Steam » : écris une commande et récupère image, prix, infos." },
];
