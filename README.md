<h1>
  <img src="public/logo.svg" alt="Logo Steam Sync Notion" width="44" height="44" align="absmiddle" />
  Steam Sync Notion
</h1>

Synchronise ta bibliothèque Steam, tes succès, tes badges et ton inventaire vers Notion, et insère des images et des statistiques Steam directement dans tes documents avec des commandes `/steam`.

> Projet indépendant : il n'est ni affilié, ni approuvé, ni sponsorisé par Valve Corporation ou par Notion Labs, Inc. Steam et Notion sont des marques de leurs propriétaires respectifs.

## Fonctionnalités

- **Synchronisation** : une page « Steam Sync Notion » contenant une base par section (bibliothèque, succès, liste de souhaits, amis, badges, inventaire, Workshop, groupes, statistiques, objets de communauté) et une page de profil.
- **Pages de jeu** : galerie d'images vérifiées, tableau des DLC (nom, prix, date, toutes leurs images), tableau de tous les succès (image, description, taux d'obtention, rareté) et objets de communauté.
- **Données Store** : tags, avis, compatibilité Steam Deck, prix et promotions, dates de sortie, dans la langue et la devise de ton choix.
- **Commandes** : `/steam gamename:cyberpunk header`, `/steam gameid:730 players`, `/steam me profile`... écrites dans une page Notion, une base de commandes ou une URL.
- **Tableau de bord** : connexion Steam et Notion, configuration par section, progression en direct, console de commandes.
- **Interface en français et en anglais** : choix mémorisé, sinon langue du navigateur.
- **Auto-hébergement** : guide pas à pas pour Docker ou un serveur Node.js, avec image et `docker-compose.yml` fournis.

## Stack technique

- Next.js 15 (App Router), React 19, TypeScript
- Tailwind CSS v4
- Steam OpenID 2.0 et API Web Steam
- Notion OAuth 2.0 (intégration publique), API Notion version `2026-03-11`
- iron-session pour le cookie de session chiffré

## Démarrage

```bash
git clone https://github.com/Suussonic/Steam-Sync-Notion.git
cd Steam-Sync-Notion
cp .env.example .env.local   # puis remplir les valeurs
npm install
npm run dev
```

Scripts : `npm run dev`, `npm run build`, `npm start`, `npm run lint`, `npm run typecheck`, `npm test` (une fois) et `npm run test:watch`. Node.js 24 ou plus est requis (la version 26, LTS actuelle, est celle de l'image Docker et de la CI).

**Auto-hébergement.** Pour Docker ou un serveur Node.js, suis [docs/HOSTING.md](docs/HOSTING.md) : création de la clé Steam et de l'intégration Notion, variables, stockage partagé et planification. Avec Docker, `cp .env.example .env` puis `docker compose up -d --build` suffisent. `GET /api/health` indique si le déploiement est utilisable.

**Publication officielle.** Le dossier à préparer avant une candidature à la galerie Notion ou un partenariat Valve (marques, logo, nom, sources non documentées) est dans [docs/PUBLICATION.md](docs/PUBLICATION.md).

## Interface multilingue

L'interface existe en **français** et en **anglais** (sélecteur FR / EN dans l'en-tête). La langue est choisie dans cet ordre :

1. celle que tu as choisie avec le sélecteur (cookie `ssn-lang`, un an) ;
2. la langue des données dans « Configurer », si elle a une traduction (français ou anglais) ;
3. la langue du navigateur ;
4. le français.

Les textes sont dans [src/lib/i18n/messages/](src/lib/i18n/messages) (`fr.ts` est la référence ; `en.ts` doit définir exactement les mêmes clés, le compilateur et les tests le vérifient) et les pages légales dans [src/lib/i18n/legal/](src/lib/i18n/legal). Pour ajouter une langue : créer son fichier de messages et son fichier légal, l'ajouter à `LOCALES` et `LOCALE_NAMES` dans [src/lib/i18n/index.ts](src/lib/i18n/index.ts), puis aux deux tables de `messages/index.ts` et `legal/index.ts`.

**Ce qui n'est pas traduit.** L'interface (pages, tableau de bord, boîte de configuration, catalogue de commandes, pages légales, erreurs des routes affichées à l'écran) l'est. Restent en français : le contenu écrit dans Notion (noms de colonnes, statuts, titres des pages et des tableaux, libellés des résultats de commandes) car l'application retrouve ses colonnes par leur nom ; les messages de progression d'une synchronisation ; et les journaux. Les données Steam (noms, descriptions, tags, prix) suivent, elles, la langue et le pays de « Configurer ».

## Qualité

`npm run typecheck`, `npm run lint`, `npm test` et `npm run build` s'exécutent à chaque pull request et à chaque push sur `main` ([ci.yml](.github/workflows/ci.yml), Node 24 et 26). Un job construit aussi l'image Docker, la démarre et interroge `/api/health`. Un audit des dépendances de production tourne en parallèle, à titre informatif.

Les tests ([tests/](tests)) utilisent [Vitest](https://vitest.dev) et un faux Notion en mémoire ([tests/helpers/fake-notion.ts](tests/helpers/fake-notion.ts)) : ils ne font aucun appel réseau. Ils couvrent les dates de sortie (sous trois fuseaux horaires), l'analyse des commandes, l'écriture sans doublon dans Notion, les DLC, la connexion Steam (OpenID), la signature du webhook, le quota d'appels, les nouvelles tentatives HTTP, la synchronisation planifiée, le choix de la langue de l'interface et la complétude des traductions. Pour signaler une faille, voir [SECURITY.md](SECURITY.md).

## Versions

Version actuelle : **1.2.0** (définie dans `package.json`, reprise dans le `User-Agent` des requêtes sortantes). Les changements de chaque version sont listés dans [CHANGELOG.md](CHANGELOG.md).

**Publier une version.**

1. Changer `version` dans `package.json` et `package-lock.json` (deux endroits dans ce dernier).
2. Ajouter une section `## [x.y.z] - date` en tête de [CHANGELOG.md](CHANGELOG.md) : son contenu devient le texte de la release.
3. Commiter, puis `git tag vx.y.z` et `git push origin vx.y.z`.

Le workflow [release.yml](.github/workflows/release.yml) vérifie que le tag correspond à la version de `package.json` et que le journal contient la section, relance les contrôles, puis crée la release GitHub. Le même contrôle est disponible en local : `node scripts/release-notes.mjs vx.y.z`.

## Variables d'environnement

Copie `.env.example` en `.env.local`. **Ne commite jamais ce fichier** (il est dans `.gitignore`).

| Variable | Rôle |
|----------|------|
| `STEAM_API_KEY` | Clé de l'API Web Steam ([steamcommunity.com/dev/apikey](https://steamcommunity.com/dev/apikey)). Reste côté serveur. |
| `SESSION_SECRET` | Secret de 32 caractères minimum qui chiffre le cookie de session et les liaisons Notion stockées. Génération : `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"` |
| `NOTION_CLIENT_ID`, `NOTION_CLIENT_SECRET` | Identifiants de l'intégration Notion publique ([notion.so/profile/integrations](https://www.notion.so/profile/integrations)). |
| `NOTION_REDIRECT_URI` | URL de retour déclarée sur l'intégration : `<app>/api/auth/notion/callback`. |
| `NEXT_PUBLIC_APP_URL` | URL publique de l'application (realm et adresse de retour du login Steam). Les variables `NEXT_PUBLIC_*` sont figées au build : reconstruire après les avoir changées. |
| `NOTION_WEBHOOK_VERIFICATION_TOKEN` | Optionnel : vérifie la signature des événements du webhook Notion. |
| `STEAMAPIS_KEY` | Optionnel : enrichit les jeux récemment joués via steamapis.com. |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Optionnel : stockage partagé (Upstash Redis) à la place du dossier local `.data`, utile à partir de plusieurs instances du serveur. |
| `CRON_SECRET` | Optionnel : secret de 16 caractères minimum qui active la synchronisation automatique quotidienne (voir plus bas). |
| `CRON_BUDGET_SECONDS` | Optionnel : durée maximale d'un appel planifié, de 30 à 280 secondes (270 par défaut). |
| `NEXT_PUBLIC_OPERATOR_NAME`, `NEXT_PUBLIC_CONTACT_EMAIL`, `NEXT_PUBLIC_DATA_REGION` | Optionnel : exploitant, contact et région d'hébergement affichés dans la politique de confidentialité. Le contact est aussi envoyé dans le `User-Agent`. |

## Commandes Steam dans Notion

Notion ne permet pas de créer de vraies commandes `/` personnalisées. L'application propose trois équivalents.

1. **Écrire directement dans une page** : dans une page partagée avec l'intégration, écris `/steam gamename:hades header` sur une ligne (le mot doit être exactement `/steam`, `!steam` fonctionne aussi). La ligne est remplacée par l'image, une citation de statistiques ou une galerie. Deux modes de détection :
   - **Analyse depuis le tableau de bord** (aucune configuration) : bouton « Analyser mes pages maintenant », ou « Surveiller » qui vérifie les pages récentes toutes les 15 s tant que l'onglet est ouvert.
   - **Webhook** (onglet fermé), voir ci-dessous.
2. **Base « Commandes Steam »** (créée à la première synchronisation, avec des exemples) : écris une commande dans la colonne *Commande* (statut « À exécuter »). Elle est exécutée à chaque synchronisation ou depuis l'onglet « Dans Notion ».
3. **URL directe** à coller dans un bloc `/image` ou `/embed` (l'application doit être publique, pas `localhost`) :
   - `/api/steam?q=gameid:1091500 header` : l'image elle-même
   - `/api/steam/gamename:hades/icon` : même chose, en chemin
   - `/api/steam?q=gamename:hades info&format=card` : carte HTML à intégrer
   - `format` : `image`, `redirect`, `json`, `text` ou `card`

Syntaxe : `gameid:<id> <commande>`, `gamename:<nom> <commande>` (guillemets pour les noms avec espaces) ou `me <commande>` pour ton profil.

| Type | Commandes |
|------|-----------|
| Images | `header`, `capsule`, `capsule-small`, `hero`, `portrait`, `logo`, `background`, `icon`, `screenshot:N`, `screenshots [n]` |
| Jeu | `info`, `name`, `description`, `price`, `discount`, `players`, `developer`, `publisher`, `release`, `reviews`, `tags`, `metacritic`, `platforms`, `genres`, `features`, `deck`, `dlc`, `news`, `trailer`, `link`, `steamdb`, `community`, `playtime` |
| Listes illustrées | `achievements` (image, nom, description, taux, catégorie, progression), `cards` (cartes et foil avec cote du Marché), `badges` (badge du jeu, ou `me badges`), `inventory` (boutique de points du jeu, ou `me inventory`) |
| Profil | `profile`, `avatar`, `level`, `games`, `recent`, `friends`, `bans` |
| Aide | `help` |

La liste complète, alias inclus, est servie par `GET /api/steam`. Les commandes `me ...` ne lisent que le compte Steam connecté.

**Variantes d'avis.** `reviews` donne un résumé ; pour une seule valeur à glisser dans une phrase : `reviews:total` (nombre d'avis), `reviews:percent` (part d'avis positifs) ou `reviews:label` (« Très positives »). Le nombre exact d'avis positifs ou négatifs n'est plus fourni par Steam : `reviews:positive` et `reviews:negative` répondent par une explication.

**Autres nouveautés.**

- `discount` : remise, prix avant et après promotion, et fin de l'offre avec son compte à rebours.
- `release` : pour un jeu à venir, la date est suivie du compte à rebours (« Bientôt — 1 mars 2027 (dans 90 jours) »).
- `deck` : le verdict Steam Deck et ce qu'il signifie.
- `tags` : les tags du jeu, du plus populaire au moins populaire.

**Langue et pays.** Par défaut, les commandes utilisent la langue et le pays choisis dans « Configurer » (français et France sans réglage). Pour une commande : `lang:english`, `lang:fr`, `country:US` ou `pays:gb`, par exemple `/steam gamename:hades price lang:english country:US`. La langue règle les données de Steam (noms, descriptions, tags) et le pays les prix ; les libellés des commandes restent en français. Le point d'accès public `/api/steam` utilise le français et la France sauf indication dans l'adresse, car ses réponses sont mises en cache pour tous.

### Webhook Notion (onglet fermé)

Les « Link Previews » de Notion sont fermées aux nouveaux développeurs : la solution officielle est le [webhook](https://developers.notion.com/reference/webhooks). Notion regroupe les modifications d'une page et prévient l'application environ **une minute** après la dernière frappe.

1. Déploie l'application en HTTPS. Pour retrouver ton espace de travail sans cookie, configure `KV_REST_API_URL` et `KV_REST_API_TOKEN` (en local, `.data/store.json` est utilisé).
2. Dans les paramètres de ton intégration Notion, onglet **Webhooks**, crée un abonnement vers `https://<ton-app>/api/notion/webhook` avec les événements `page.created`, `page.content_updated` et `page.properties_updated`.
3. Notion envoie un `verification_token` unique, affiché dans les **logs serveur**. Colle-le dans Notion (*Verify*) et dans `NOTION_WEBHOOK_VERIFICATION_TOKEN`.
4. Dans le tableau de bord, onglet Commandes puis « Dans Notion », active « Exécution automatique ». Le jeton Notion est alors conservé chiffré (AES-256-GCM) côté serveur ; le désactiver ou déconnecter Notion le supprime.
5. Partage ta page avec l'intégration (menu `...` puis *Connexions*).

Les lignes tapées il y a moins de 10 s sont ignorées pour ne pas exécuter une commande à moitié écrite.

## DLC dans Notion

Chaque page de jeu contient un tableau **DLC** : une ligne par DLC (nom, date, prix, remise, gratuit). Chaque ligne a une colonne **Images** et, dans sa page, une section « Images » : en-tête, capsule, petite capsule, capsule héros, jaquette et bannière quand elles existent, plus les captures d'écran en miniature. Ces images viennent de la liste du Store, donc elles existent toutes.

**Possession.** L'API Web Steam ne permet pas de savoir quels DLC un compte possède : `GetOwnedGames` ne renvoie jamais les DLC, même quand on les demande un par un avec `appids_filter` (vérifié sur un compte réel). La colonne **Possédé** est donc à cocher :

- la case **Possédé** de chaque DLC, ou
- la case **Tous les DLC possédés** sur la ligne du jeu dans la base Bibliothèque : tous ses DLC sont cochés à la prochaine synchronisation.

La synchronisation ne décoche jamais une case. Elle ne coche que ce qu'elle peut prouver (DLC présent dans la liste des jeux possédés, ou « Tous les DLC possédés »).

**Mise à jour depuis une ancienne version.** Les anciennes pages contenaient en plus une liste à puces des DLC, qui doublonnait le tableau. Elle est retirée une seule fois par page (marqueur `DLC v3`) : seuls le titre « DLC (x possédés / y au total) » et les puces qui pointent vers le Store sont supprimés. Les lignes DLC existantes reçoivent leurs images au passage. Cette première synchronisation est plus longue, car Notion limite à environ 3 requêtes par seconde.

## Données de jeux dans Notion

Les bases **Bibliothèque** et **Liste de souhaits** ont les mêmes colonnes de données Store :

| Colonne | Contenu |
|---------|---------|
| Tags | Les tags Steam du jeu (Monde ouvert, RPG...), du plus populaire au moins populaire ; 0, 5, 10 ou 20 par jeu |
| Avis (total), Avis positifs (%), Évaluation | Nombre d'avis, part d'avis positifs et libellé Steam (« Très positives ») |
| Compatibilité Deck | Vérifié, Jouable, Non pris en charge ou Inconnu |
| Prix, Prix initial, Remise (%), Tarification | Prix payé, prix avant promotion, remise et Gratuit / Payant / En promotion ; un jeu gratuit vaut 0 |
| Date de sortie, Sortie prévue, Jours avant sortie | Un jeu sorti remplit « Date de sortie » ; un jeu à venir remplit « Sortie prévue » et le compte à rebours « Jours avant sortie » |

**Langue et région.** Dans « Configurer », la langue règle les noms, descriptions et tags ; le pays règle les prix, en devise locale (la colonne prend le format de devise Notion du pays : euro, dollar, livre, franc suisse, yen...). Seuls les pays dont Steam facture dans la monnaie du pays sont proposés. Défaut : français, France (EUR).

**Tags sans connexion Steam.** Les tags viennent de `IStoreService/GetTagList` (noms traduits) et de `IStoreBrowseService/GetItems` (identifiants par jeu), sans clé ni compte : aucun mot de passe Steam n'est demandé.

**Nombre exact d'avis positifs et négatifs.** Il n'est pas disponible : `store.steampowered.com/appreviews` répond par une redirection vers la page d'accueil du Store (vérifié le 2026-12-01). Seuls le total, le pourcentage et le libellé de Steam sont fournis.

**Mise à jour depuis la 1.0.** Les colonnes « Prix (€) » et « Prix initial (€) » sont renommées en « Prix » et « Prix initial » dans Notion, avec leurs valeurs conservées, y compris dans les tableaux DLC. Les nouvelles colonnes sont ajoutées à la première synchronisation.

## Rappels de sortie

L'API Notion ne permet pas de définir un rappel sur une date. Les rappels sont donc des **vues** de la base « Liste de souhaits », créées par l'application ([vues de l'API Notion](https://developers.notion.com/guides/data-apis/working-with-views.md)) :

- **Sorties à venir** : tous les jeux qui ont une date de sortie prévue, du plus proche au plus lointain.
- **Sorties dans les 30 jours** : ceux qui sortent d'ici un mois.

Chaque jeu porte aussi « Jours avant sortie », mis à jour à chaque synchronisation. Pour que le compte à rebours avance chaque jour sans ouvrir le tableau de bord, active la [synchronisation automatique](#synchronisation-automatique). Pour être prévenu, utilise les rappels de Notion sur une propriété de date ou une automatisation de base de données : ils s'appuient sur « Sortie prévue ».

Les vues sont créées si elles n'existent pas, et recréées si tu les supprimes ; l'option « Vues des sorties à venir » de la section Liste de souhaits, dans « Configurer », les désactive. Si Notion refuse leur création, la synchronisation continue sans elles.

Quand un jeu sort, Steam passe sa date dans « Date de sortie » : la synchronisation vide alors « Sortie prévue » et « Jours avant sortie », et le jeu quitte les vues.

## Synchronisation automatique

La synchronisation peut tourner chaque jour sans ouvrir le tableau de bord. C'est **optionnel des deux côtés** :

- **Hébergeur** : définir `CRON_SECRET` et un planificateur qui appelle `GET /api/cron/sync` avec l'en-tête `Authorization: Bearer <CRON_SECRET>` : le profil `scheduler` de [docker-compose.yml](docker-compose.yml), un cron système ou n'importe quel service d'appels HTTP réguliers. Le stockage partagé (`KV_REST_API_URL`, `KV_REST_API_TOKEN`) n'est utile qu'avec plusieurs instances du serveur.
- **Utilisateur** : l'interrupteur « Synchronisation automatique quotidienne » du tableau de bord. Il n'apparaît utilisable que si l'hébergeur a configuré le secret, et rien n'est stocké tant qu'il est désactivé.

**Ce qui est conservé** quand l'utilisateur l'active : son jeton Notion (chiffré AES-256-GCM avec une clé dérivée de `SESSION_SECRET`), son SteamID, son profil public, ses préférences, les identifiants des pages créées dans Notion et le résultat de la dernière exécution. Tout est supprimé à la désactivation et à la déconnexion de Notion.

**Fonctionnement.** Chaque appel traite les comptes à synchroniser : ceux qui n'ont jamais tourné, ceux dont la dernière exécution a été interrompue ou a échoué, et ceux dont la dernière exécution complète date de plus de 20 heures. Les comptes en attente depuis le plus longtemps passent en premier. Une synchronisation n'écrit que ce qui a changé, donc une exécution suivante est rapide.

**Budget de temps.** Une grande bibliothèque peut être longue à synchroniser. Quand le temps imparti (`CRON_BUDGET_SECONDS`) est écoulé, l'exécution s'arrête proprement : aucun nouveau jeu n'est écrit, les sections restantes sont laissées, et le compte reste « à faire ». L'appel suivant reprend et complète. La collecte des données Steam avant l'écriture n'est pas comptée dans ce budget.

## Structure du projet

```
src/
  app/                       Pages et routes (App Router)
    page.tsx                 Accueil
    dashboard/               Tableau de bord
    privacy/, terms/         Politique de confidentialité, conditions d'utilisation
    api/
      health/                Sonde de santé (hébergeur, Docker)
      auth/                  Connexion Steam (OpenID), Notion (OAuth), déconnexion
      sync/                  Synchronisation en flux (SSE)
      config/                Préférences de synchronisation
      steam/                 Endpoint public des commandes
      commands/              Base de commandes, analyse des pages, exécution automatique
      notion/webhook/        Webhook Notion
  components/
    ui/                      Boutons, cartes, onglets, interrupteurs, icônes
    layout/                  En-tête, pied de page, pages légales
    dashboard/               Panneaux du tableau de bord (synchronisation, commandes)
  lib/
    auth/                    Session, OpenID Steam, OAuth Notion
    config/                  Identité de l'application, configuration de synchronisation, variables obligatoires
    i18n/                    Langues de l'interface : choix de la langue, messages (fr, en), pages légales
    infra/                   HTTP (retries, pacing), cache, stockage, journaux
    steam/                   Client API, Store, images, quota, moteur de commandes
    notion/
      client.ts              Client Notion, retries, cadence des requêtes
      sync/                  Moteur de synchronisation : collecte (steam-data), structure (scaffold,
                             schemas), puis un module par base (library, achievements, badges...)
      commands/              Commandes dans Notion (base, lignes /steam, blocs)
      schedule/              Synchronisation automatique : enregistrement chiffré, comptes à traiter, budget de temps
      webhook/               Webhook et liaison d'espace de travail
tests/                       Tests Vitest et faux Notion en mémoire
scripts/                     Outils de release (texte de la release depuis le journal)
docs/                        Guide d'hébergement et dossier de publication
Dockerfile, docker-compose.yml   Image et déploiement auto-hébergés
.github/                     Intégration continue, workflow de release
```

## Performance

- Les sources Steam indépendantes (Store, succès, objets de communauté, DLC...) sont récupérées **en parallèle**.
- Un cache (mémoire et disque, `<tmp>/steam-sync-notion-cache`) évite de redemander les mêmes données publiques ; les données personnelles ne sont gardées qu'en mémoire.
- Une re-synchronisation n'écrit dans Notion que les éléments **modifiés** (comparaison propriété par propriété) ; les pages de jeu, tableaux de succès, DLC, badges et objets inchangés ne coûtent aucune écriture.
- Le Store Steam limite `appdetails` à environ 200 requêtes toutes les 5 minutes : au-delà, les jeux restants sont complétés par l'API batch `IStoreBrowseService/GetItems`.
- Les images (galerie, couvertures) ne sont ajoutées que si elles existent, sur des hôtes CDN que Notion sait charger.

## Conformité Steam et Notion

**Steam (conditions d'utilisation de l'API Web Steam)**

- Les données d'un utilisateur ne sont lues que pour le compte connecté par OpenID, à sa demande (synchronisation ou commande). Aucune route n'accepte un SteamID arbitraire.
- La clé d'API reste côté serveur, n'est jamais envoyée au navigateur ni écrite dans les journaux.
- Un compteur s'arrête à 90 000 appels par jour (limite Valve : 100 000). Avec `KV_REST_API_URL` et `KV_REST_API_TOKEN`, les appels de toutes les instances serveur sont additionnés ; sans stockage partagé, le compteur est propre à chaque processus. Les erreurs 429 déclenchent un recul exponentiel.
- Les requêtes s'identifient avec un `User-Agent` honnête (`SteamSyncNotion/<version>`).
- Le bouton officiel « Sign in through Steam » est utilisé ; les pages indiquent l'origine des données, la non-affiliation et renvoient vers la politique de confidentialité.
- Certaines sources ne font pas partie de l'API Web documentée : Store (`appdetails`, `storesearch`, `IStoreBrowseService/GetItems`, `IStoreService/GetTagList`), pages de la Communauté (cartes, inventaire, groupes) et Marché (`priceoverview`). Elles sont utilisées avec cache et cadence limitée, et sont à confirmer avec Valve avant une publication officielle.

**Notion (documentation développeur)**

- Intégration publique OAuth 2.0 avec `state` anti-CSRF ; la version d'API est épinglée (`Notion-Version: 2026-03-11`).
- Limites de débit : cadence d'environ 3 requêtes par seconde et par connexion, gestion de `429` et `529` avec `Retry-After`, nouvelles tentatives bornées. Les écritures non idempotentes (création de page, ajout de blocs) ne sont pas rejouées après une erreur `5xx`.
- Webhook : signature `X-Notion-Signature` (HMAC-SHA256) vérifiée, accusé de réception immédiat, traitement après la réponse.
- À la déconnexion, le jeton est révoqué (`/v1/oauth/revoke`) et les copies chiffrées du serveur (commandes automatiques, synchronisation quotidienne) sont supprimées.
- L'application ne supprime que les blocs qu'elle a elle-même générés (galerie, ancienne liste de DLC, profil).

**Confidentialité et sécurité**

- Cookie de session chiffré (7 jours, `HttpOnly`, `SameSite=Lax`, `Secure` en production) ; actions de déconnexion en `POST`.
- Connexion Steam : vérification locale de l'assertion OpenID (mode, endpoint, `return_to`, identité, champs signés) puis `check_authentication`, avec un état à usage unique lié au navigateur.
- La configuration envoyée au serveur est validée (types et bornes) avant d'être enregistrée.
- La route `/api/cron/sync` compare le secret en temps constant, refuse tout appel sans secret configuré, et n'est utile qu'aux comptes qui ont activé l'option.
- Pages `/privacy` et `/terms` en français et en anglais, à compléter avec `NEXT_PUBLIC_OPERATOR_NAME`, `NEXT_PUBLIC_CONTACT_EMAIL` et `NEXT_PUBLIC_DATA_REGION` (voir [docs/PUBLICATION.md](docs/PUBLICATION.md)).
- Avant une publication sur la galerie d'intégrations Notion ou un partenariat Valve, suivre le [dossier de publication](docs/PUBLICATION.md) : accord de Valve sur les sources hors API Web documentée, règles de marque sur le logo et le nom.

## Licence

Code distribué sous licence [MIT](LICENSE). La licence couvre le code du projet ; les marques Steam et Notion, leurs logos et les données Steam restent la propriété de leurs détenteurs.
