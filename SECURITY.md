# Politique de sécurité

## Versions prises en charge

Seule la dernière version publiée reçoit des correctifs de sécurité (voir [CHANGELOG.md](CHANGELOG.md)).

## Signaler une faille

Ne publie pas la faille dans un ticket public. Utilise le signalement privé de GitHub : onglet **Security** du dépôt, puis **Report a vulnerability**.

Indique :

- la version concernée et la façon de reproduire le problème ;
- ce qu'un attaquant peut obtenir (accès à un compte Steam ou Notion, lecture de jetons, écriture dans un espace Notion...) ;
- si possible, une correction proposée.

Aucun jeton, mot de passe ni clé d'API ne doit figurer dans le signalement. Si l'un d'eux a été exposé, révoque-le d'abord (déconnexion de Notion dans le tableau de bord, clé Steam sur la page des clés d'API).

## Ce qui est protégé

Le projet ne demande jamais de mot de passe Steam. Il conserve un cookie de session chiffré et, uniquement avec l'exécution automatique activée, une copie chiffrée du jeton Notion. Le détail est dans la [politique de confidentialité](src/app/privacy/page.tsx) et la section « Conformité » du [README](README.md).

Sont notamment dans le périmètre : la vérification de la connexion Steam (OpenID), la signature du webhook Notion, le chiffrement des données stockées, la validation de la configuration envoyée au serveur et la fuite de jetons dans les journaux.
