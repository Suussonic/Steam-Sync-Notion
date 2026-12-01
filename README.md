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

Scripts : `npm run dev`, `npm run build`, `npm start`, `npm run lint`, `npm run typecheck`. Node.js 20.9 ou plus est requis.

## Versions

Version actuelle : **1.1.0** (définie dans `package.json`, reprise dans le `User-Agent` des requêtes sortantes). Les changements de chaque version sont listés dans [CHANGELOG.md](CHANGELOG.md).

## Variables d'environnement

Copie `.env.example` en `.env.local`. **Ne commite jamais ce fichier** (il est dans `.gitignore`).

| Variable | Rôle |
|----------|------|
| `STEAM_API_KEY` | Clé de l'API Web Steam ([steamcommunity.com/dev/apikey](https://steamcommunity.com/dev/apikey)). Reste côté serveur. |
| `SESSION_SECRET` | Secret de 32 caractères minimum qui chiffre le cookie de session et les liaisons Notion stockées. Génération : `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"` |
| `NOTION_CLIENT_ID`, `NOTION_CLIENT_SECRET` | Identifiants de l'intégration Notion publique ([notion.so/profile/integrations](https://www.notion.so/profile/integrations)). |
| `NOTION_REDIRECT_URI` | URL de retour déclarée sur l'intégration : `<app>/api/auth/notion/callback`. |
| `NEXT_PUBLIC_APP_URL` | URL publique de l'application (realm et adresse de retour du login Steam). |
| `NOTION_WEBHOOK_VERIFICATION_TOKEN` | Optionnel : vérifie la signature des événements du webhook Notion. |
| `STEAMAPIS_KEY` | Optionnel : enrichit les jeux récemment joués via steamapis.com. |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Optionnel : stockage partagé (Upstash Redis) à la place du dossier local `.data`. |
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
| Jeu | `info`, `name`, `description`, `price`, `players`, `developer`, `publisher`, `release`, `reviews`, `metacritic`, `platforms`, `genres`, `features`, `deck`, `dlc`, `news`, `trailer`, `link`, `steamdb`, `community`, `playtime` |
| Listes illustrées | `achievements` (image, nom, description, taux, catégorie, progression), `cards` (cartes et foil avec cote du Marché), `badges` (badge du jeu, ou `me badges`), `inventory` (boutique de points du jeu, ou `me inventory`) |
| Profil | `profile`, `avatar`, `level`, `games`, `recent`, `friends`, `bans` |
| Aide | `help` |

La liste complète, alias inclus, est servie par `GET /api/steam`. Les commandes `me ...` ne lisent que le compte Steam connecté.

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
| Date de sortie, Sortie prévue | Un jeu sorti remplit « Date de sortie » ; un jeu à venir remplit « Sortie prévue » |

**Langue et région.** Dans « Configurer », la langue règle les noms, descriptions et tags ; le pays règle les prix, en devise locale (la colonne prend le format de devise Notion du pays : euro, dollar, livre, franc suisse, yen...). Seuls les pays dont Steam facture dans la monnaie du pays sont proposés. Défaut : français, France (EUR).

**Tags sans connexion Steam.** Les tags viennent de `IStoreService/GetTagList` (noms traduits) et de `IStoreBrowseService/GetItems` (identifiants par jeu), sans clé ni compte : aucun mot de passe Steam n'est demandé.

**Nombre exact d'avis positifs et négatifs.** Il n'est pas disponible : `store.steampowered.com/appreviews` répond par une redirection vers la page d'accueil du Store (vérifié le 2026-12-01). Seuls le total, le pourcentage et le libellé de Steam sont fournis.

**Mise à jour depuis la 1.0.** Les colonnes « Prix (€) » et « Prix initial (€) » sont renommées en « Prix » et « Prix initial » dans Notion, avec leurs valeurs conservées, y compris dans les tableaux DLC. Les nouvelles colonnes sont ajoutées à la première synchronisation.

## Structure du projet

```
src/
  app/                       Pages et routes (App Router)
    page.tsx                 Accueil
    dashboard/               Tableau de bord
    privacy/, terms/         Politique de confidentialité, conditions d'utilisation
    api/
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
    config/                  Identité de l'application, configuration de synchronisation
    infra/                   HTTP (retries, pacing), cache, stockage, journaux
    steam/                   Client API, Store, images, quota, moteur de commandes
    notion/
      client.ts              Client Notion, retries, cadence des requêtes
      sync/                  Moteur de synchronisation : collecte (steam-data), structure (scaffold,
                             schemas), puis un module par base (library, achievements, badges...)
      commands/              Commandes dans Notion (base, lignes /steam, blocs)
      webhook/               Webhook et liaison d'espace de travail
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
- À la déconnexion, le jeton est révoqué (`/v1/oauth/revoke`) et la copie chiffrée du serveur supprimée.
- L'application ne supprime que les blocs qu'elle a elle-même générés (galerie, ancienne liste de DLC, profil).

**Confidentialité et sécurité**

- Cookie de session chiffré (7 jours, `HttpOnly`, `SameSite=Lax`, `Secure` en production) ; actions de déconnexion en `POST`.
- Connexion Steam : vérification locale de l'assertion OpenID (mode, endpoint, `return_to`, identité, champs signés) puis `check_authentication`, avec un état à usage unique lié au navigateur.
- La configuration envoyée au serveur est validée (types et bornes) avant d'être enregistrée.
- Pages `/privacy` et `/terms` à compléter avec `NEXT_PUBLIC_OPERATOR_NAME` et `NEXT_PUBLIC_CONTACT_EMAIL`.
- Avant une publication sur la galerie d'intégrations Notion ou un partenariat Valve, vérifier auprès de chaque éditeur les règles d'utilisation de leurs marques dans le nom du produit.

## Licence

Code distribué sous licence [MIT](LICENSE). La licence couvre le code du projet ; les marques Steam et Notion, leurs logos et les données Steam restent la propriété de leurs détenteurs.
