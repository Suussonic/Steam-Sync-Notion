# Journal des modifications

Format inspiré de [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/). Le projet suit le [versionnage sémantique](https://semver.org/lang/fr/).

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
