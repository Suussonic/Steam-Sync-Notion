# Changelog

## [1.0.1] - 2026-12-01

Version de correctifs, sans nouvelle section de synchronisation.

### Corrigé

- Dates de sortie décalées d'un jour (ou d'un mois) selon le fuseau horaire du serveur : « 13 Mar, 2023 » devenait le 12 mars et « Mar 2023 » le 28 février. L'analyse ne dépend plus du fuseau, accepte les mois français abrégés (« sept. », « févr. »), refuse les dates inexistantes et les textes comme « To be announced » ou « Q1 2027 » au lieu d'inventer une date. Une année seule vaut le 31 décembre.
- Jeux pas encore sortis : la date annoncée est maintenant écrite dans une colonne « Sortie prévue » (bibliothèque et liste de souhaits), distincte de « Date de sortie ». Elle est vidée quand le jeu sort.
- Prix : un jeu gratuit est écrit à 0 au lieu de garder un ancien prix ; dans la liste de souhaits, « Prix initial » et « Remise » sont vidés quand la promotion se termine.
- Réponses Steam illisibles (page HTML servie avec un code 200) : lues par un lecteur commun qui renvoie « pas de données » au lieu de lever une erreur, pour tous les appels de `steam/api.ts` et `steamapis.ts`. Une réponse illisible de la fiche d'un jeu n'est plus mémorisée comme « jeu sans données ».
- Journaux : un système de fichiers en lecture seule (hébergement serverless) ne fait plus échouer la synchronisation ; les journaux passent par le dossier temporaire, puis par la sortie standard seule.

### Modifié

- Quota de 90 000 appels Steam par jour : avec `KV_REST_API_URL` et `KV_REST_API_TOKEN`, les appels de toutes les instances serveur sont additionnés. Sans stockage partagé, le compteur reste propre à chaque processus.
- Nouvelle colonne « Sortie prévue » : elle est ajoutée automatiquement aux bases existantes à la première synchronisation.

### Retiré

- `postcss.config.mjs` (doublon inactif de `postcss.config.js`) et `tailwind.config.ts` (vide, inutilisé avec Tailwind v4).

## [1.0.0] - 2026-11-29

Première version stable.

### Ajouté

- Synchronisation de la bibliothèque Steam vers Notion : une page « Steam Sync Notion » avec une base de données par section (bibliothèque, succès, profil, liste de souhaits, amis, badges, inventaire, Workshop, groupes, statistiques, objets de communauté).
- Commandes `/steam` (images, prix, joueurs, succès, cartes, badges, inventaire, profil...) exécutables depuis une page Notion, une base de commandes ou une URL, avec webhook Notion pour l'exécution automatique.
- Pages de jeu complètes : galerie d'images vérifiées, tableau de tous les succès (image, description, taux d'obtention, rareté), objets de communauté.
- Tableau des DLC de chaque jeu avec nom, prix, date de sortie et toutes leurs images (en-tête, capsules, jaquette, captures), case « Possédé » par DLC et case « Tous les DLC possédés » par jeu.
- Tableau de bord à onglets : connexion Steam et Notion, configuration par section, progression en direct, console et catalogue de commandes.
- Pages `/privacy` et `/terms`, logo du projet, favicon.
- Conformité Steam et Notion : OpenID renforcé, révocation du jeton Notion à la déconnexion, quota de 90 000 appels Steam par jour, `User-Agent` explicite, version d'API Notion épinglée, en-têtes de sécurité, `.env.example`.

### Modifié

- Interface entièrement refaite (design system, mise en page, accessibilité), sans emoji.
- Code découpé en modules (`auth`, `config`, `infra`, `notion`, `steam`, composants `ui`, `layout`, `dashboard`) ; l'ancien module de synchronisation de plus de 2 700 lignes est réparti en une quinzaine de fichiers.
- Chargement plus rapide : requêtes en parallèle, cache et réécriture limitée à ce qui a changé.
- La liste à puces des DLC des pages de jeu est supprimée : seul le tableau des DLC est conservé.
- `APP_VERSION` provient désormais de `package.json`.

### Corrigé

- Images qui ne se chargeaient pas : hôtes d'images acceptés par Notion, vérification des URL et sources de secours.
- Lignes écrasées à chaque synchronisation (badges, objets de communauté) : clés d'identification uniques par ligne ; les propriétés à choix multiples sont comparées comme des ensembles.
- Limites de débit Notion : pacing des requêtes et nouvelles tentatives adaptées aux écritures.
- DLC affichés « 0 possédés » à tort : Steam n'expose pas la possession des DLC, la case « Possédé » est désormais pilotée par l'utilisateur et jamais décochée par la synchronisation.

### Mise à jour depuis 0.x

- La première synchronisation après la mise à jour est plus longue : nettoyage de l'ancienne liste de DLC (marqueur `DLC v3`) et ajout des images aux lignes DLC existantes. Notion limite à environ 3 requêtes par seconde.
- Node.js 20.9 ou plus est requis.
