# Changelog

## [1.2.1] - 2026-12-01

### Ajouté

**Icone de la page Notion**

- La page principale « Steam Sync Notion » possède le logo du projet comme icône à sa création. Les pages existantes sans icône sont corrigées à la prochaine synchronisation ; une icône personnalisée est conservée.
- Le logo est converti en PNG (`public/notion-icon.png`, dérivé de `public/logo.svg`) et envoyé directement à Notion via l'API File Upload : aucune URL publique du site n'est nécessaire, même en local. Une fois l'icône présente, aucun nouvel envoi n'est effectué.

## [1.2.0] - 2026-12-01

Version consacrée à la qualité, aux commandes et aux rappels de sortie, à l'interface multilingue et à l'auto-hébergement.

### Ajouté

**Qualité et automatisation**

- Tests automatisés avec Vitest (`npm test`, `npm run test:watch`) et un faux Notion en mémoire : dates de sortie sous trois fuseaux horaires, analyse et exécution des commandes, écriture sans doublon, DLC et nettoyage de l'ancienne liste, vues de sorties, connexion Steam (OpenID), signature du webhook, quota d'appels, nouvelles tentatives HTTP, synchronisation planifiée, notes de release, choix de la langue et complétude des traductions.
- Intégration continue GitHub Actions (Node 24 et 26) : vérification des types, lint, tests et build à chaque pull request et push sur `main`, un job qui construit l'image Docker, la démarre et interroge `/api/health`, plus un audit des dépendances de production à titre informatif.
- Workflow de release : un tag `vX.Y.Z` vérifie la version de `package.json` et la présence de la section du journal, relance les contrôles et publie la release GitHub avec le texte du journal (`scripts/release-notes.mjs`).
- `SECURITY.md` : procédure de signalement d'une faille.
- Synchronisation automatique quotidienne, optionnelle : route `/api/cron/sync` protégée par `CRON_SECRET`, appelée par un planificateur HTTP (profil `scheduler` de `docker-compose.yml`, cron système...), interrupteur dans le tableau de bord. Le compte à synchroniser est conservé côté serveur (jeton Notion chiffré) uniquement quand l'utilisateur l'active.
- Budget de temps des synchronisations planifiées (`CRON_BUDGET_SECONDS`) : à l'échéance, l'exécution s'arrête proprement et l'appel suivant reprend.

**Commandes et rappels de sortie**

- Commandes `tags` (tags du jeu) et `discount` (remise, prix avant et après, fin de l'offre avec compte à rebours ; alias `promo`, `promotion`, `remise`, `solde`).
- Variantes d'avis `reviews:total`, `reviews:percent` et `reviews:label`, utilisables dans une phrase. `reviews:positive` et `reviews:negative` répondent par une explication claire.
- Langue et pays par commande : `lang:english`, `country:US` (alias `langue`, `language`, `pays`). Par défaut, la langue et le pays de « Configurer » s'appliquent, y compris dans le webhook et l'analyse de page.
- Colonne « Jours avant sortie » (bibliothèque et liste de souhaits), rafraîchie à chaque synchronisation.
- Deux vues créées par l'API sur la liste de souhaits : « Sorties à venir » et « Sorties dans les 30 jours ». Option « Vues des sorties à venir » dans « Configurer » pour les désactiver.

**Interface multilingue et auto-hébergement**

- Interface en français et en anglais : sélecteur FR / EN dans l'en-tête, choix mémorisé dans le cookie `ssn-lang`. Sans choix, la langue vient du réglage « Langue » de « Configurer » quand elle a une traduction, sinon du navigateur, sinon le français. Concerne l'accueil, le tableau de bord, la boîte de configuration, le catalogue de commandes, les pages légales et les erreurs de routes affichées à l'écran (`src/lib/i18n/`).
- Pages `/privacy` et `/terms` en anglais, avec la mention du cookie de langue.
- `docs/HOSTING.md` : création de la clé Steam et de l'intégration Notion, variables, déploiement Docker ou Node.js, stockage, planification, vérification, dépannage.
- Auto-hébergement Docker : `Dockerfile` (build en plusieurs étapes, utilisateur sans droits, volume `/app/.data`, sonde de santé), `.dockerignore` et `docker-compose.yml` avec un profil `scheduler` qui appelle `/api/cron/sync` toutes les heures.
- Route `GET /api/health` : 200 quand les variables obligatoires sont présentes, 503 avec leurs noms (jamais les valeurs) sinon.
- `docs/PUBLICATION.md` : ce qui est prêt, ce que l'exploitant doit faire, exigences Notion et Valve, sources hors API Web documentée avec un modèle de demande d'accord écrit, règles de marque sur le logo et le nom, liste de contrôle.

### Modifié

- Node.js 24 ou plus est requis (`engines`) ; la CI et l'image Docker utilisent Node 26, la LTS actuelle. `@types/node` passe à la version 24. Les actions GitHub `checkout` et `setup-node` passent en version 7.
- `next` et `eslint-config-next` passent de 15.5.18 à 15.5.29, ce qui corrige les avis de sécurité publiés pour 15.5.18 (déni de service et SSRF sur les Server Actions, cache) ; `npm audit fix` met à jour trois dépendances indirectes (`nanoid`, `sharp`, `source-map-js`).
- `release` ajoute le compte à rebours pour un jeu à venir ; `deck` donne le verdict et sa signification. Un jeu sorti vide « Sortie prévue » et « Jours avant sortie ».
- Le cache des fiches du Store passe en version 5 (fin de promotion).
- Le point d'accès public `/api/steam` garde le français et la France par défaut, car ses réponses sont partagées ; la langue se choisit dans l'adresse avec `lang:`.
- Le script `lint` utilise `eslint src tests`.
- La déconnexion de Notion supprime aussi l'enregistrement de la synchronisation automatique.
- Le verrou « une synchronisation à la fois par compte » est partagé entre synchronisation manuelle et planifiée.
- La table des identifiants conservés d'une synchronisation à l'autre est unique (`src/lib/notion/schedule/sync-ids.ts`) au lieu d'être répétée.
- Le pied de page reprend l'attribution demandée par Valve (« © année Valve Corporation. Steam et le logo Steam sont des marques... »).
- La politique de confidentialité décrit les données conservées pour la synchronisation automatique et le cookie de langue. `OPERATOR_NAME` est vide par défaut ; les pages légales choisissent alors la formulation générique dans la langue de l'interface.
- Les pages sont rendues à la demande (la langue dépend du cookie et du navigateur), y compris `/privacy` et `/terms` qui étaient statiques.
- `next.config.ts` produit une sortie autonome quand `BUILD_STANDALONE=true` (utilisé par le Dockerfile uniquement). Les exports `maxDuration` des routes sont retirés.
- `vitest.config.ts` transforme le JSX, pour tester les composants de rendu de texte.

### Corrigé

- `npm ci` échouait sous Linux (Docker, GitHub Actions) : le `package-lock.json` généré sous Windows n'avait pas les entrées `@emnapi/core` et `@emnapi/runtime`, dépendances de `@img/sharp-wasm32`. Elles y sont ajoutées.

### Connu

- Une alerte `npm audit` reste ouverte sur `postcss`, embarqué dans Next.js : son correctif n'existe que dans Next.js 16 (version majeure). L'application ne traite aucun CSS fourni par un utilisateur.
- La boucle de traitement des commandes était déjà isolée (un échec n'empêche pas les suivantes) ; elle est maintenant couverte par un test.
- Le nombre exact d'avis positifs et négatifs n'est pas disponible : `store.steampowered.com/appreviews` n'existe plus.
- L'API Notion ne permet pas de définir un rappel sur une date : les vues et la colonne « Jours avant sortie » en tiennent lieu.
- Le contenu écrit dans Notion (noms de colonnes, statuts, titres, libellés des résultats de commandes), les messages de progression d'une synchronisation et les journaux restent en français : l'application retrouve ses colonnes par leur nom.
- Ce qui dépend d'un tiers ne peut pas l'être par du code : accord de Valve sur les sources hors API Web documentée, décision sur le logo (il reprend une forme de cube proche de celle de Notion et un symbole Steam, contraire aux règles de Valve sur son logo) et sur le nom, captures d'écran, soumission de la fiche Notion. Ils sont détaillés dans `docs/PUBLICATION.md`.

### Mise à jour depuis 1.1

Node.js 24 ou plus est requis. Les colonnes et les vues sont créées à la prochaine synchronisation. Pour une image Docker ou une publication, voir `docs/HOSTING.md` et `docs/PUBLICATION.md`.

## [1.1.0] - 2026-12-01

Version consacrée aux données de jeux.

### Ajouté

- Colonne « Tags » (bibliothèque et liste de souhaits) : les tags Steam de chaque jeu, du plus populaire au moins populaire, en 0, 5, 10 ou 20 par jeu. Ils viennent de `IStoreService/GetTagList` et de `IStoreBrowseService/GetItems` : aucune connexion Steam ni mot de passe.
- Colonnes d'avis : « Avis (total) », « Avis positifs (%) » et « Évaluation » (libellé Steam, par exemple « Très positives »).
- Colonne « Compatibilité Deck » (Vérifié, Jouable, Non pris en charge, Inconnu). Ne pas la confondre avec « Steam Deck (h) », qui est un temps de jeu.
- Colonnes de prix « Prix initial », « Remise (%) » et « Tarification » (Gratuit, Payant, En promotion) dans la bibliothèque ; « Tarification » est aussi dans la liste de souhaits.
- Langue et pays des données Store réglables dans « Configurer » (16 langues, 21 pays). La langue règle noms, descriptions et tags ; le pays règle les prix, en devise locale.
- Nombre de tags par jeu réglable dans « Configurer ».

### Modifié

- Colonnes « Prix (€) » et « Prix initial (€) » renommées « Prix » et « Prix initial », dans la bibliothèque, la liste de souhaits et les tableaux DLC. Le renommage se fait dans Notion même, valeurs conservées. Le format de devise de la colonne suit le pays choisi.
- Liste de souhaits : « Prix initial » et « Remise (%) » sont toujours écrits (le prix avant promotion vaut le prix payé hors promotion), au lieu d'être vidés.
- Le cache des données Store est séparé par langue et par pays : changer de langue ne mélange plus les textes ni les prix. Les caches existants sont ignorés une fois.
- Les images de la bibliothèque réutilisent les données Store déjà chargées, sans requête supplémentaire par jeu.

### Non réalisé

- Nombre exact d'avis positifs et négatifs : `store.steampowered.com/appreviews` répond par une redirection vers la page d'accueil du Store (vérifié le 2026-12-01). Seuls le total, le pourcentage et le libellé de Steam sont fournis.

### Mise à jour depuis 1.0

- Les nouvelles colonnes sont ajoutées aux bases existantes à la première synchronisation, et les colonnes de prix sont renommées automatiquement.
- Les langues et pays proposés se limitent aux pays dont Steam facture dans la monnaie du pays. La devise affichée par Notion n'a pas été vérifiée sur un vrai espace Notion.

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
