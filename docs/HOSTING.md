# Héberger Steam Sync Notion

Ce guide part de zéro : créer les accès Steam et Notion, renseigner les variables, déployer avec Docker ou sur un serveur Node.js, planifier la synchronisation quotidienne, puis vérifier.

- [1. Avant de commencer](#1-avant-de-commencer)
- [2. Clé de l'API Steam](#2-clé-de-lapi-steam)
- [3. Intégration Notion](#3-intégration-notion)
- [4. Variables d'environnement](#4-variables-denvironnement)
- [5. Déployer avec Docker](#5-déployer-avec-docker)
- [6. Autre hébergeur Node.js](#6-autre-hébergeur-nodejs)
- [7. Synchronisation quotidienne](#7-synchronisation-quotidienne)
- [8. Vérifier le déploiement](#8-vérifier-le-déploiement)
- [Stockage et plusieurs instances](#stockage-et-plusieurs-instances)
- [Dépannage](#dépannage)

## 1. Avant de commencer

Il faut :

- une machine qui reste allumée (serveur, VPS, mini-PC) avec Docker, ou Node.js 24 ou plus ;
- une adresse **HTTPS** publique (le webhook de Notion l'exige, et Steam renvoie l'utilisateur vers cette adresse après la connexion) ;
- un compte Steam et une clé d'API ;
- un compte Notion et une intégration OAuth ;
- un secret de session, que tu génères toi-même :

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Pour un essai local, `http://localhost:3000` suffit : voir [Démarrage du README](../README.md#démarrage).

## 2. Clé de l'API Steam

1. Connecte-toi sur [steamcommunity.com/dev/apikey](https://steamcommunity.com/dev/apikey).
2. Indique le nom de domaine de ton déploiement et accepte les [conditions de l'API Web Steam](https://steamcommunity.com/dev/apiterms).
3. Copie la clé dans `STEAM_API_KEY`. Elle reste côté serveur : ne la mets jamais dans une variable `NEXT_PUBLIC_*`.

## 3. Intégration Notion

La connexion utilise OAuth 2.0 ([documentation](https://developers.notion.com/guides/authorization/overview.md)).

1. Ouvre le [portail développeur Notion](https://app.notion.com/developers/connections) et crée une **intégration OAuth**.
2. Portée d'installation : **Any workspace** (n'importe quel espace de travail). Elle ne peut pas être modifiée après la création.
3. Dans la section OAuth, ajoute l'URI de redirection : `https://<ton-domaine>/api/auth/notion/callback`. Elle doit être identique, caractère pour caractère, à `NOTION_REDIRECT_URI`.
4. Active les capacités de lecture, d'insertion et de mise à jour de contenu.
5. Dans l'onglet de configuration, copie l'identifiant client dans `NOTION_CLIENT_ID` et le secret dans `NOTION_CLIENT_SECRET`.

L'autorisation fonctionne dès que l'identifiant, le secret et l'URI sont renseignés : aucune validation par Notion n'est nécessaire pour l'utiliser toi-même. Une candidature à la galerie est un autre sujet : voir [PUBLICATION.md](PUBLICATION.md).

Le webhook (commandes automatiques onglet fermé) se configure plus tard : voir le [README](../README.md#webhook-notion-onglet-fermé).

## 4. Variables d'environnement

Le modèle complet est [.env.example](../.env.example).

| Variable | Obligatoire | Rôle |
|----------|-------------|------|
| `STEAM_API_KEY` | oui | Clé de l'API Web Steam. |
| `SESSION_SECRET` | oui | 32 caractères minimum : chiffre le cookie de session et les copies stockées. Le changer déconnecte tout le monde et rend illisibles les liaisons enregistrées (webhook, synchronisation quotidienne). |
| `NOTION_CLIENT_ID`, `NOTION_CLIENT_SECRET` | oui | Identifiants de l'intégration Notion. |
| `NOTION_REDIRECT_URI` | oui | `https://<domaine>/api/auth/notion/callback`. |
| `NEXT_PUBLIC_APP_URL` | oui en production | URL publique, sans barre finale. Sert de realm et d'adresse de retour à la connexion Steam. |
| `NEXT_PUBLIC_OPERATOR_NAME`, `NEXT_PUBLIC_CONTACT_EMAIL`, `NEXT_PUBLIC_DATA_REGION` | recommandées | Exploitant, contact et région d'hébergement, affichés dans la politique de confidentialité et les conditions. |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | non | Stockage partagé (Upstash Redis), utile à partir de plusieurs instances. `UPSTASH_REDIS_REST_URL` et `UPSTASH_REDIS_REST_TOKEN` sont acceptées aussi. |
| `CRON_SECRET` | pour la synchronisation quotidienne | 16 caractères minimum. |
| `CRON_BUDGET_SECONDS` | non | Durée maximale d'un appel planifié, de 30 à 280 (270 par défaut). |
| `NOTION_WEBHOOK_VERIFICATION_TOKEN` | pour le webhook | Fourni par Notion lors de la création de l'abonnement. |
| `STEAMAPIS_KEY` | non | Enrichit les jeux récemment joués. |

**Les variables `NEXT_PUBLIC_*` sont écrites dans l'application au moment du build.** Les changer demande de reconstruire (`--build-arg` avec Docker, `npm run build` sinon). Les autres sont lues au démarrage.

## 5. Déployer avec Docker

L'image ([Dockerfile](../Dockerfile)) contient le serveur Next.js autonome, tourne sans droits administrateur et expose une sonde `GET /api/health` (code 200 quand les variables obligatoires sont présentes, 503 sinon, avec le nom de celles qui manquent).

**Avec Docker Compose** ([docker-compose.yml](../docker-compose.yml)) :

```bash
cp .env.example .env          # puis remplir les valeurs
docker compose up -d --build
```

- Les données du serveur (liaisons de webhook, synchronisations planifiées, compteur d'appels) sont dans le volume `data`, monté sur `/app/.data`. Sauvegarde-le comme n'importe quel volume Docker.
- Pour la synchronisation quotidienne, ajoute `CRON_SECRET` dans `.env` puis lance aussi le planificateur, qui appelle `/api/cron/sync` toutes les heures (seuls les comptes dus, environ une fois par jour, sont traités) : `docker compose --profile scheduler up -d`.
- Mise à jour : `git pull` puis `docker compose up -d --build`.

**Avec `docker run`** :

```bash
docker build -t steam-sync-notion \
  --build-arg NEXT_PUBLIC_APP_URL=https://steam.example.com \
  --build-arg NEXT_PUBLIC_OPERATOR_NAME="Ton nom" \
  --build-arg NEXT_PUBLIC_CONTACT_EMAIL=contact@example.com .
docker run -d --name steam-sync-notion --env-file .env -p 3000:3000 \
  -v steam-sync-data:/app/.data steam-sync-notion
```

**HTTPS.** Le conteneur parle en HTTP sur le port 3000 : place-le derrière un proxy inverse qui gère le certificat. Avec [Caddy](https://caddyserver.com), par exemple, ce fichier `Caddyfile` suffit :

```
steam.example.com {
    reverse_proxy localhost:3000
}
```

## 6. Autre hébergeur Node.js

Node.js 24 ou plus, puis :

```bash
npm ci
npm run build
npm start        # écoute sur le port 3000 (variable PORT)
```

Le dossier `.data` du projet doit être **inscriptible et conservé** entre les redémarrages. Programme `GET https://<domaine>/api/cron/sync` avec l'en-tête `Authorization: Bearer <CRON_SECRET>` (cron système ou service d'appels HTTP).

## 7. Synchronisation quotidienne

Elle est optionnelle des deux côtés : l'hébergeur définit `CRON_SECRET` et un planificateur, puis chaque utilisateur active l'interrupteur de son tableau de bord ([détails dans le README](../README.md#synchronisation-automatique)).

Le planificateur est :

- **Docker Compose** : le profil `scheduler` ;
- **ailleurs** : n'importe quel appel HTTP régulier. Une fois par jour suffit ; plus souvent est sans danger, car seuls les comptes dont la dernière exécution complète a plus de 20 heures sont traités, et une exécution interrompue reprend à l'appel suivant.

Pour tester à la main :

```bash
curl -H "Authorization: Bearer $CRON_SECRET" https://<domaine>/api/cron/sync
# {"accounts":0,"due":0,"succeeded":0,"partial":0,"failed":0,"postponed":0}
```

Sans secret ou avec un mauvais secret, la route répond 503 (non configurée) ou 401.

## 8. Vérifier le déploiement

1. `https://<domaine>/api/health` répond `{"status":"ok", ...}`. Un 503 liste les variables obligatoires absentes (leurs noms seulement).
2. La page d'accueil s'affiche, le bouton « Sign in through Steam » te ramène sur le tableau de bord.
3. « Connecter Notion » t'envoie sur Notion puis te ramène sans erreur.
4. Une première synchronisation crée la page « Steam Sync Notion ».
5. Optionnel : l'exécution automatique des commandes et la synchronisation quotidienne s'activent depuis le tableau de bord.

## Stockage et plusieurs instances

- Les liaisons de webhook, les synchronisations planifiées et le compteur d'appels Steam sont écrits dans `.data/store.json`. Il doit être conservé entre les redémarrages (volume Docker, dossier inscriptible). Si le dossier du projet est en lecture seule, l'application bascule vers le dossier temporaire du système : ces données ne survivent alors pas à un redémarrage.
- À partir de **plusieurs instances** du serveur, configure le stockage partagé (`KV_REST_API_URL`, `KV_REST_API_TOKEN`) : le compteur d'appels Steam est alors additionné entre instances.
- Le verrou « une synchronisation à la fois par compte », le cache en mémoire et la cadence des requêtes Notion restent propres à chaque processus.
- Une synchronisation lancée depuis le tableau de bord n'a pas de limite de durée côté application ; les appels planifiés s'arrêtent d'eux-mêmes après `CRON_BUDGET_SECONDS` et l'appel suivant reprend.

## Dépannage

| Symptôme | Cause probable |
|----------|----------------|
| `/api/health` répond 503 | Une variable obligatoire manque (le nom est dans la réponse), ou `SESSION_SECRET` fait moins de 32 caractères. |
| Notion refuse la redirection | `NOTION_REDIRECT_URI` n'est pas identique à l'URI déclarée sur l'intégration (schéma, domaine, barre finale). |
| La connexion Steam échoue ou boucle | `NEXT_PUBLIC_APP_URL` ne correspond pas à l'adresse réellement utilisée, ou n'a pas été prise en compte faute de nouveau build. |
| Le tableau de bord indique que l'hébergeur n'a pas configuré de planificateur | `CRON_SECRET` absent ou de moins de 16 caractères. |
| La synchronisation quotidienne ne tourne jamais | Aucun planificateur n'appelle `/api/cron/sync`, ou l'utilisateur n'a pas activé l'interrupteur. |
| Le webhook ne déclenche rien | `NOTION_WEBHOOK_VERIFICATION_TOKEN` absent, URL non déclarée dans l'onglet Webhooks, ou page non partagée avec l'intégration. |
| Les prix ou noms sont dans la mauvaise langue | Langue et pays se règlent dans « Configurer » ou par commande avec `lang:` et `country:`. |
