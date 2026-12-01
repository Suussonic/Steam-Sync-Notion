# Dossier de publication

Ce document prépare une publication officielle de Steam Sync Notion (galerie Notion, annonce publique, partenariat). Il sépare ce qui est **déjà prêt dans le dépôt**, ce qui **dépend d'une décision de l'exploitant**, et ce que **seuls Notion et Valve peuvent accorder**. Rien ici n'est un avis juridique : en cas de doute sur les marques ou les données personnelles, demande conseil avant de publier.

- [1. Ce qui est prêt](#1-ce-qui-est-prêt)
- [2. Avant toute publication : à faire par l'exploitant](#2-avant-toute-publication--à-faire-par-lexploitant)
- [3. Notion](#3-notion)
- [4. Valve](#4-valve)
- [5. Marques, logo et nom](#5-marques-logo-et-nom)
- [6. Liste de contrôle](#6-liste-de-contrôle)

## 1. Ce qui est prêt

| Exigence | Où c'est traité |
|----------|-----------------|
| Politique de confidentialité publique | Page `/privacy`, en français et en anglais ([src/lib/i18n/legal/](../src/lib/i18n/legal)). Elle décrit chaque donnée lue, chaque donnée conservée, la durée, la suppression et le partage. |
| Conditions d'utilisation publiques | Page `/terms`, en français et en anglais. |
| Exploitant et contact | Variables `NEXT_PUBLIC_OPERATOR_NAME` et `NEXT_PUBLIC_CONTACT_EMAIL` ; sans elles, les pages emploient une formulation générique. |
| Région de stockage | Variable `NEXT_PUBLIC_DATA_REGION`, ajoutée à la politique de confidentialité quand elle est renseignée. |
| Non-affiliation et attribution des marques | Pied de page de chaque page, dans la langue de l'interface, avec l'attribution demandée par Valve. |
| Aucun mot de passe Steam | Connexion par OpenID, vérifiée localement puis auprès de Steam. |
| Données lues uniquement pour le compte connecté, à sa demande | Aucune route n'accepte un SteamID arbitraire ; commandes `me ...` limitées au compte connecté. |
| Clé d'API gardée côté serveur | Jamais envoyée au navigateur ni écrite dans les journaux. |
| Plafond d'appels Steam | Compteur à 90 000 appels par jour pour une limite de 100 000, partagé entre instances avec le stockage partagé. |
| Suppression des données | « Déconnecter Notion » révoque le jeton et supprime les copies chiffrées du serveur. |
| Interface multilingue | Français et anglais, choix mémorisé ou langue du navigateur. |
| Hébergement documenté | [HOSTING.md](HOSTING.md). |

## 2. Avant toute publication : à faire par l'exploitant

Ces points ne se règlent pas dans le code :

1. **Renseigner l'exploitant.** Définir `NEXT_PUBLIC_OPERATOR_NAME`, `NEXT_PUBLIC_CONTACT_EMAIL` et `NEXT_PUBLIC_DATA_REGION` (puis reconstruire, ces variables sont figées au build). Sans elles, les pages légales disent seulement « l'exploitant de ce service » : une candidature ne peut pas s'appuyer là-dessus. La région doit être celle où tourne réellement le serveur et son stockage.
2. **Relire les pages légales** avec ton hébergeur réel : la politique cite le stockage partagé et le dossier temporaire du serveur ; adapte-la si tu utilises un autre service (sauvegardes, journaux d'un proxy, etc.).
3. **Avoir sa propre clé Steam.** La licence de l'API Web Steam est « personnelle » et propre à une application ; la clé ne se partage pas ([conditions, section 2](https://steamcommunity.com/dev/apiterms)). Chaque exploitant déclare son domaine et utilise sa clé.
4. **Ouvrir un canal de contact et de signalement.** L'adresse de contact doit être surveillée, et le dépôt doit activer le signalement privé de vulnérabilités ([SECURITY.md](../SECURITY.md)).

## 3. Notion

La documentation Notion sur la [publication d'une connexion](https://developers.notion.com/guides/connections-and-tokens/public-integrations/marketplace-listing.md) indique :

- seules les connexions publiques de portée **Any workspace** peuvent être listées (portée non modifiable après la création, voir [HOSTING.md](HOSTING.md#3-intégration-notion)) ;
- la candidature se fait depuis le [tableau de bord des listings](https://www.notion.so/profile/connections) : nom et description, catégorie et étiquettes, images et logo, connexion associée ;
- la revue par l'équipe Notion prend de 5 à 10 jours ouvrés, par courriel ;
- les refus viennent de problèmes de **marque**, de qualité ou de critères de base non remplis, et on peut corriger puis soumettre à nouveau ;
- la publication est **facultative** : la connexion fonctionne par OAuth sans être listée.

À préparer pour la fiche (à rédiger par l'exploitant) :

| Élément | Source dans le dépôt |
|---------|---------------------|
| Nom et description courte | [README](../README.md), section Fonctionnalités |
| Captures d'écran | À réaliser sur un déploiement réel : accueil, tableau de bord, page de jeu dans Notion avec galerie et succès, console de commandes |
| URL de la politique et des conditions | `https://<domaine>/privacy` et `https://<domaine>/terms` |
| Adresse de support | `NEXT_PUBLIC_CONTACT_EMAIL` |
| Logo | Voir la section 5 : **ne pas candidater avec le logo actuel sans accord** |

Consulte aussi le guide [Notion Connection Gallery Best Practices](https://www.notion.com/notiondevs/Notion-Integration-Gallery-Best-Practices-997825927fd6473e89617ce0c329145c?pvs=4) cité par Notion, car les critères de revue y sont détaillés et peuvent changer.

## 4. Valve

Les [conditions d'utilisation de l'API Web Steam](https://steamcommunity.com/dev/apiterms) imposent notamment les points suivants. La colonne de droite dit où le projet les respecte.

| Condition | Respect |
|-----------|---------|
| Publier une politique de confidentialité, n'utiliser les données que comme l'utilisateur le demande, l'informer de ce qui est conservé, indiquer le pays de stockage | Pages `/privacy` et `/terms`, `NEXT_PUBLIC_DATA_REGION` (à renseigner, voir section 2) |
| Ne pas intercepter ni conserver le mot de passe Steam | OpenID : le mot de passe ne passe jamais par l'application |
| Fournir les données « en l'état » avec une clause de non-garantie équivalente | Conditions d'utilisation, section « Données Steam » |
| Garder la clé confidentielle et personnelle | Variable serveur uniquement, section 2 point 3 |
| Ne pas laisser croire à un lien avec Valve ou Steam | Pied de page et conditions ; voir la section 5 pour le logo et le nom |
| Ne pas dégrader Steam ; 100 000 appels par jour au plus | Cadence limitée, nouvelles tentatives à recul exponentiel, plafond à 90 000 |
| Pas de marketing non sollicité, pas de triche | Aucune fonction de ce type |
| Liens vers Valve sans attribut `nofollow` | Aucun lien de ce type n'est marqué `nofollow` |

### Sources hors API Web documentée : accord écrit à demander

L'API Web Steam documentée ne fournit pas tout. Le projet lit aussi les sources ci-dessous ; elles fonctionnent aujourd'hui sans clé ou avec des pages publiques, mais **ne sont pas couvertes par la documentation de l'API Web** et peuvent changer sans préavis.

| Source | Usage | Code |
|--------|-------|------|
| Store `api/appdetails` | Fiche complète d'un jeu | [src/lib/steam/api.ts](../src/lib/steam/api.ts) |
| Store `api/storesearch` | Recherche d'un jeu par nom (commande `gamename:`) | [src/lib/steam/store.ts](../src/lib/steam/store.ts) |
| `IStoreBrowseService/GetItems` | Données de jeux et de DLC en lot | [src/lib/steam/store.ts](../src/lib/steam/store.ts) |
| `IStoreService/GetTagList` | Noms des tags | [src/lib/steam/tags.ts](../src/lib/steam/tags.ts) |
| `ILoyaltyRewardsService/QueryRewardItems` | Boutique de points | [src/lib/steam/api.ts](../src/lib/steam/api.ts) |
| Pages de la Communauté (`gamecards`, `inventory`, `gid/.../memberslistxml`) | Cartes, inventaire, groupes | [src/lib/steam/api.ts](../src/lib/steam/api.ts) |
| Marché `market/priceoverview` | Cote des cartes | [src/lib/steam/api.ts](../src/lib/steam/api.ts) |

Valve n'indique pas de procédure dédiée. Les conditions donnent `webapi@valvesoftware.com` pour les échanges sur l'API Web ; une demande écrite peut s'y adresser. Modèle à adapter :

```
Subject: Written confirmation request - Steam Sync Notion (Steam Web API key <your key owner / domain>)

Hello,

I operate Steam Sync Notion (<URL>), a free tool that copies the data of the signed-in
Steam user (library, achievements, wishlist, badges, inventory) into that user's own Notion
workspace, and inserts Steam information into Notion pages on request. Users sign in with
Steam OpenID; no password is requested. The application is independent and says so on
every page. Privacy policy: <URL>/privacy.

Besides the documented Steam Web API, it reads the following sources, with caching and
rate limiting, only for the signed-in user or for public game data:
  - store.steampowered.com/api/appdetails and /api/storesearch
  - IStoreBrowseService/GetItems and IStoreService/GetTagList
  - ILoyaltyRewardsService/QueryRewardItems
  - steamcommunity.com pages: gamecards, inventory, group memberslistxml
  - steamcommunity.com/market/priceoverview

Could you confirm in writing that this use is acceptable, or tell us which of these
sources we should not use? We stay below 100,000 Web API calls per day.

Thank you,
<name, role, contact>
```

Tant qu'aucune réponse n'est reçue, ne présente pas l'usage de ces sources comme approuvé par Valve (les conditions interdisent de laisser croire à une approbation, section 2 et 5).

## 5. Marques, logo et nom

### Logo

Les règles de Valve sur son logo ([Steam Branding](https://partner.steamgames.com/doc/marketing/branding)) disent, entre autres, que le logo Steam :

- ne doit pas laisser penser qu'un contenu non Valve est approuvé ou affilié à Valve ;
- ne doit pas être un élément principal ou prépondérant d'un contenu non Valve ;
- doit rester **seul** et ne peut pas être combiné à un objet, y compris d'autres logos, mots, graphismes ou symboles.

Le logo actuel du projet ([public/logo.svg](../public/logo.svg)) reprend un symbole Steam dans une forme de cube proche de celle de Notion, et il est affiché en grand sur l'accueil et dans le README. Il est donc en tension avec ces règles, et Notion refuse aussi des listings pour des problèmes de marque. **Décision à prendre avant la candidature :**

1. obtenir un accord écrit de Valve et de Notion pour ce logo ; ou
2. utiliser un logo propre au projet, sans élément de marque, pour la candidature, le README et le site (`public/logo.svg`, favicon, composant [Logo](../src/components/ui/Logo.tsx)) ; le bouton officiel « Sign in through Steam » reste, lui, autorisé tel que fourni par Steam.

Le choix et le dessin du logo restent à l'exploitant.

### Nom du produit

« Steam Sync Notion » contient deux marques déposées. Un nom descriptif qui les cite est courant, mais les règles de chacun peuvent exiger un autre nom pour une listing officielle. **Prévois un nom de repli** avant de candidater. Ce qu'il faudrait changer :

| Élément | Où |
|---------|-----|
| Nom affiché, titre des pages, `User-Agent` | `APP_NAME` et `USER_AGENT` dans [src/lib/config/app.ts](../src/lib/config/app.ts) |
| Titre de la page créée dans Notion | `MAIN_PAGE_TITLE` dans [src/lib/notion/sync/scaffold.ts](../src/lib/notion/sync/scaffold.ts). L'application retrouve la page de l'utilisateur par ce titre : un changement crée une nouvelle page pour les comptes existants. |
| Textes de l'interface qui citent le nom | `sync.description` dans [src/lib/i18n/messages/](../src/lib/i18n/messages) |
| Logo (titre et description accessibles) | [public/logo.svg](../public/logo.svg) |
| Paquet, README, dépôt GitHub | `name` de `package.json` et `package-lock.json`, titre du README, nom du dépôt |

## 6. Liste de contrôle

- [ ] `NEXT_PUBLIC_OPERATOR_NAME`, `NEXT_PUBLIC_CONTACT_EMAIL` et `NEXT_PUBLIC_DATA_REGION` renseignées sur le déploiement public
- [ ] Pages `/privacy` et `/terms` relues avec l'hébergement réel
- [ ] Clé Steam propre à l'exploitant, domaine déclaré
- [ ] Signalement privé de vulnérabilités activé sur GitHub
- [ ] Décision sur le logo (accord écrit ou logo propre) appliquée partout
- [ ] Nom de repli choisi, ou accord sur le nom actuel
- [ ] Demande de confirmation envoyée à Valve pour les sources de la section 4, réponse archivée
- [ ] Captures d'écran et description de la fiche Notion rédigées
- [ ] Fiche soumise depuis le tableau de bord des listings Notion
