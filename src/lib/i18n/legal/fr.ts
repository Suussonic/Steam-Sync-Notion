import type { LegalDocuments } from "@/lib/i18n/legal/types";

export const legalFr: LegalDocuments = {
  privacy: {
    title: "Politique de confidentialité",
    intro:
      "{app} lit des données de ton compte Steam, à ta demande, pour les écrire dans ton espace Notion. Cette page explique quelles données sont traitées, où elles sont conservées et comment les supprimer.",
    sections: [
      {
        title: "Responsable du service",
        blocks: [
          {
            type: "p",
            when: "contact",
            text: "Ce service est exploité par **{operator}**. Pour toute question ou demande relative à tes données : {contact}.",
          },
          {
            type: "p",
            when: "no-contact",
            text: "Ce service est exploité par **{operator}**. Pour toute question relative à tes données, utilise les coordonnées de l'exploitant ou le dépôt public du projet.",
          },
        ],
      },
      {
        title: "Données traitées",
        blocks: [
          {
            type: "ul",
            items: [
              "**À la connexion Steam** : ton identifiant SteamID64, le nom de ton profil, ton avatar et l'adresse de ta page de profil. Aucun mot de passe n'est demandé : la connexion passe par le service OpenID de Steam.",
              "**À ta demande** (bouton de synchronisation ou commande /steam) : ta bibliothèque et ton temps de jeu, tes succès, tes badges, ta liste d'amis, tes groupes, ta liste de souhaits, ton inventaire, tes éléments du Workshop et tes statistiques de jeu. Ces données sont lues pour le seul compte connecté, avec l'API Web Steam et les pages publiques de la Communauté Steam, selon les sections que tu as activées.",
              "**À la connexion Notion** : un jeton d'accès délivré par Notion, le nom de ton espace de travail et les identifiants des pages et bases de données créées. L'application n'accède qu'aux pages que tu as autorisées.",
              "**Journaux techniques** : étapes de synchronisation, compteurs et erreurs, sans jeton d'accès ni donnée de connexion. Seuls les quatre derniers chiffres de ton SteamID y figurent.",
            ],
          },
          {
            type: "p",
            text: "Les données Steam lues pour une synchronisation sont écrites dans ton espace Notion. L'application ne les conserve pas après la synchronisation, hormis un cache mémoire de quelques minutes pour accélérer les commandes.",
          },
        ],
      },
      {
        title: "Ce qui est conservé, et où",
        blocks: [
          {
            type: "ul",
            items: [
              "**Cookie de session chiffré** (7 jours, non lisible par les scripts de la page) : SteamID, profil public, jeton Notion, identifiants des pages créées et préférences de synchronisation.",
              "**Cookie de langue** (`ssn-lang`, 1 an) : la langue d'interface que tu as choisie. Il ne contient aucune donnée personnelle et ne sert pas à te suivre.",
              "**Exécution automatique des commandes** (optionnelle, désactivée par défaut) : jeton Notion, SteamID et identifiant de la base de commandes, chiffrés (AES-256-GCM) sur le serveur. Cette copie est supprimée quand tu désactives l'option ou que tu déconnectes Notion.",
              "**Synchronisation automatique quotidienne** (optionnelle, désactivée par défaut) : jeton Notion (chiffré AES-256-GCM), SteamID, profil public, préférences de synchronisation, identifiants des pages créées dans Notion, et le résultat de la dernière exécution (date, réussite ou erreur). Cette copie est supprimée quand tu désactives l'option ou que tu déconnectes Notion.",
              "**Cache de données publiques** (métadonnées de jeux, prix, images) : fichiers temporaires du serveur, sans donnée personnelle.",
            ],
          },
          { type: "p", when: "region", text: "Les données du serveur sont hébergées dans la région suivante : {region}." },
        ],
      },
      {
        title: "Partage des données",
        blocks: [
          {
            type: "p",
            text: "Tes données ne sont ni vendues, ni utilisées pour de la publicité ou du suivi. Elles sont échangées uniquement avec Steam (Valve Corporation) pour les lire, avec Notion pour les écrire dans ton espace, et avec l'hébergeur du service pour son fonctionnement.",
          },
        ],
      },
      {
        title: "Contrôler et supprimer tes données",
        blocks: [
          {
            type: "ul",
            items: [
              "**Déconnecter Notion** (tableau de bord) : le jeton est révoqué auprès de Notion et les copies chiffrées du serveur (exécution automatique des commandes, synchronisation quotidienne) sont supprimées.",
              "**Déconnexion** : le cookie de session est détruit. Tu peux aussi retirer l'intégration depuis les paramètres de connexions de Notion.",
              "**Pages créées dans Notion** : elles t'appartiennent et restent dans ton espace tant que tu ne les supprimes pas.",
              "Tu peux demander l'accès, la rectification ou l'effacement des données conservées en écrivant à l'exploitant.",
            ],
          },
        ],
      },
      {
        title: "Sécurité",
        blocks: [
          {
            type: "p",
            text: "Les échanges se font en HTTPS en production. La clé de l'API Steam et les secrets de l'application restent côté serveur. Les cookies de session sont chiffrés, inaccessibles aux scripts et limités aux requêtes du même site. Les commandes personnelles ne lisent que le compte connecté.",
          },
        ],
      },
      {
        title: "Modifications",
        blocks: [{ type: "p", text: "Cette politique peut évoluer avec le service ; la version publiée sur cette page fait foi." }],
      },
    ],
  },

  terms: {
    title: "Conditions d'utilisation",
    intro: "En utilisant {app}, tu acceptes les conditions ci-dessous. Le service est exploité par {operator}.",
    sections: [
      {
        title: "Le service",
        blocks: [
          {
            type: "p",
            text: "{app} synchronise des données de ton compte Steam vers ton espace Notion et permet d'y insérer des informations Steam avec des commandes /steam. Il est fourni gratuitement, tel quel, sans garantie de disponibilité ni d'exactitude.",
          },
        ],
      },
      {
        title: "Ton compte et ton usage",
        blocks: [
          {
            type: "ul",
            items: [
              "Tu dois être le titulaire du compte Steam et de l'espace Notion que tu connectes.",
              "Tu respectes les conditions de Steam (accord de souscription Steam et conditions d'utilisation de l'API Web Steam) et celles de Notion.",
              "L'usage est personnel. Toute tentative de contourner les limites du service ou de surcharger Steam ou Notion est interdite.",
              "Les données sont lues uniquement pour le compte connecté, à ta demande.",
            ],
          },
        ],
      },
      {
        title: "Données Steam",
        blocks: [
          {
            type: "p",
            text: "Les données Steam sont fournies par Valve Corporation. Elles peuvent être incomplètes, en retard ou indisponibles (profil privé, limites de débit, service en maintenance). Les prix et cotes affichés sont indicatifs.",
          },
        ],
      },
      {
        title: "Marques et non-affiliation",
        blocks: [
          {
            type: "p",
            text: "Steam et le logo Steam sont des marques de Valve Corporation. Notion est une marque de Notion Labs, Inc. {app} est un projet indépendant : il n'est ni affilié, ni approuvé, ni sponsorisé par Valve ou par Notion.",
          },
        ],
      },
      {
        title: "Responsabilité",
        blocks: [
          {
            type: "p",
            text: "L'application écrit uniquement dans les pages Notion que tu autorises et peut mettre à jour les pages qu'elle a créées. Fais une copie de tes contenus importants. Dans les limites permises par la loi, l'exploitant n'est pas responsable des pertes ou altérations de données, ni des interruptions du service.",
          },
        ],
      },
      {
        title: "Fin de l'accès",
        blocks: [
          {
            type: "p",
            text: "Tu peux arrêter d'utiliser le service à tout moment en déconnectant Notion puis ton compte Steam. L'exploitant peut suspendre l'accès en cas d'abus ou pour préserver le service.",
          },
        ],
      },
      {
        title: "Contact",
        blocks: [
          {
            type: "p",
            when: "contact",
            text: "Pour toute question : {contact}. Le traitement des données personnelles est décrit dans la [politique de confidentialité](/privacy).",
          },
          {
            type: "p",
            when: "no-contact",
            text: "Pour toute question, utilise les coordonnées de l'exploitant ou le dépôt public du projet. Le traitement des données personnelles est décrit dans la [politique de confidentialité](/privacy).",
          },
        ],
      },
    ],
  },
};
