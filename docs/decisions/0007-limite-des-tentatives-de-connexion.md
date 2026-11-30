# 0007 — Limite des tentatives de connexion et d'inscription

- Date : 2026-11-30
- Statut : Acceptée

## Contexte

La connexion et l'inscription doivent résister aux essais en masse : deviner un
mot de passe, ou créer des comptes en série.

Better Auth a un limiteur intégré, mais il ne protège pas nos formulaires. Les
server actions `signIn` et `signUp` appellent `auth.api.*`, et dans
better-auth 1.7.29 ce chemin ne passe jamais par le limiteur :

- le limiteur n'est appelé que par le router HTTP de `/api/auth/*` :
  `onRequestRateLimit` dans `dist/api/index.mjs` (lignes 168 à 176), appelé
  depuis le `handler` de `dist/auth/base.mjs` (lignes 24 à 46) ;
- `auth.api.*` passe par `dispatchAuthEndpoint` (`dist/api/to-auth-endpoints.mjs`
  et `dist/api/dispatch.mjs`), qui exécute les hooks mais n'appelle jamais le
  limiteur. Passer `headers` ou `asResponse` n'y change rien.

De plus, sur `/api/auth/*`, le limiteur stocke ses compteurs en mémoire par
défaut. Sur Vercel, chaque instance a sa propre mémoire : les compteurs sont
dispersés et remis à zéro à chaque démarrage, donc la limite est inefficace.

Options étudiées :

1. Passer `headers` ou `asResponse` à `auth.api.*`.
2. Appeler `auth.handler()` depuis l'action, pour passer par le router HTTP.
3. Un limiteur maison dans le hook `before` de Better Auth, avec les compteurs
   en base.
4. Un limiteur sur Redis (Upstash).

## Décision

- Un **limiteur maison dans le hook `before`** de Better Auth. Ce hook
  s'exécute pour les server actions **et** pour `/api/auth/*` : une seule
  politique couvre les deux chemins. Il s'applique aux chemins
  `/sign-in/email`, `/sign-in/username` et `/sign-up/email`, avant la validation
  de l'inscription.
- Les compteurs vivent dans une **table dédiée `auth_attempt`** (modèle
  `AuthAttempt`) : `key` (clé primaire), `count` et `windowStart` (début de la
  fenêtre, en millisecondes). La table `rate_limit` sert seulement au limiteur
  intégré. Raison : ce limiteur purge lui-même `rate_limit` sans regarder les
  clés (`deleteExpiredRows` dans `dist/api/rate-limiter/index.mjs`, lignes 174
  à 184 : il supprime toutes les lignes dont `lastRequest` est plus ancien que
  sa plus longue fenêtre, environ 60 s). Nos compteurs y seraient effacés, et un
  attaquant pourrait les remettre à zéro en appelant `/api/auth/get-session`.
- Trois compteurs :
  - par **appareil**, grâce à un cookie `device_id` (identifiant aléatoire,
    `httpOnly`, valable un an). Clé : `rl:device:<uuid>:<action>`. Le cookie
    n'est gardé que s'il a la forme d'un UUID ; sinon, le compteur est sauté ;
  - par **IP**, lue avec `getIP` de Better Auth, à partir des en-têtes
    `x-vercel-forwarded-for` puis `x-forwarded-for`. Clé :
    `rl:ip:<ip>:<action>` ;
  - par **identifiant**, pour la connexion seulement. Clé :
    `rl:identifier:<hash>:sign-in`, où `<hash>` est le SHA-256 (en hexadécimal)
    de l'email ou du pseudo en minuscules. Haché : pas d'email en clair dans la
    base, une longueur fixe, et plus d'erreur d'index sur une valeur géante.
- Si l'IP ou le cookie manque, le compteur correspondant est sauté, au lieu de
  mettre tout le monde dans un seul compteur commun.
- Chaque tentative est comptée par une seule requête SQL atomique
  (`INSERT … ON CONFLICT … DO UPDATE`), pour qu'une rafale de requêtes
  simultanées ne passe pas entre une lecture et une écriture.
- La fenêtre est **fixe** : elle commence au premier essai et le compteur repart
  à zéro quand elle est écoulée. À la frontière entre deux fenêtres, jusqu'à
  2 × le seuil d'essais restent possibles. C'est accepté pour sa simplicité.
- Toutes les tentatives sont comptées, réussies ou non : c'est plus simple, et
  une vraie personne se connecte rarement plusieurs fois de suite.
- Seuils :

  | Action      | Compteur    | Seuil       | Raison                                                                                                                                                       |
  | ----------- | ----------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
  | Connexion   | appareil    | 5 / 5 min   | Une personne qui s'est trompée de mot de passe réessaie 2 ou 3 fois. Au-delà, c'est un script. La fenêtre est courte, donc peu gênante.                      |
  | Connexion   | IP          | 20 / 15 min | Large, car une IP est souvent partagée (wifi d'une soirée NBA entre amis, 4G, NAT). C'est le filet contre un script qui supprime son cookie.                 |
  | Connexion   | identifiant | 10 / 15 min | Protège un compte précis contre un essai massif venu de plusieurs IP. Un tiers peut bloquer un compte tant que son attaque continue, par fenêtres de 15 min. |
  | Inscription | appareil    | 3 / 1 h     | Créer un compte est rare. Ça freine la création de comptes en série.                                                                                         |
  | Inscription | IP          | 10 / 1 h    | Laisse plusieurs amis s'inscrire depuis le même wifi le soir du lancement d'une ligue.                                                                       |

- Tous les compteurs concernés sont consommés, même après un refus, pour
  annoncer le délai le plus long. Si l'un d'eux est dépassé, le hook refuse la
  tentative avec une erreur `TOO_MANY_REQUESTS` et un message en français,
  neutre (sans tutoiement ni vouvoiement), avec le délai le plus long des
  compteurs dépassés, arrondi à la minute supérieure :
  « Trop de tentatives. Nouvel essai possible dans N minutes. »
  (« dans 1 minute » au singulier, « dans quelques secondes » sous 60 s).
- Si la base est indisponible, la tentative échoue avec une erreur : c'est un
  choix volontaire, « fermé en cas de panne », plutôt que de laisser passer des
  essais sans limite.
- Pour les autres routes de `/api/auth/*`, le limiteur intégré reste actif
  (100 requêtes par 10 s), avec `enabled: true` et `storage: "database"` : ses
  compteurs vont dans la table `rate_limit`. Avec `customRules`, il est
  désactivé seulement pour les trois chemins exacts `/sign-in/email`,
  `/sign-in/username` et `/sign-up/email`, déjà limités par le hook, pour ne pas
  compter une requête deux fois. Ces chemins viennent de la même liste que celle
  du hook. Une règle `/sign-in/*` aurait laissé `/sign-in/social` sans aucune
  limite.
- Le code vit dans `apps/web` et `packages/db`, pas dans `packages/core` : c'est
  de l'infrastructure de sécurité, pas une règle du jeu.

Alternatives écartées :

- **`headers` ou `asResponse`** : sans effet, `auth.api.*` ne passe toujours pas
  par le limiteur.
- **`auth.handler()` depuis l'action** : le plugin `nextCookies` ignore ces
  appels, il faudrait recopier les cookies de session à la main. Fragile.
- **Redis (Upstash)** : une dépendance et un service externe de plus, pour un
  besoin que la base Neon couvre déjà.
- **La table partagée `rate_limit`** : le limiteur intégré la purge sans
  regarder les clés, donc nos compteurs pouvaient être remis à zéro par
  n'importe quelle requête sur `/api/auth/*`.
- **Le CLI `@better-auth/cli`** pour créer la table : un outil de plus, pour
  quatre lignes de schéma Prisma.

## Conséquences

- Deux tables et deux migrations Prisma : `rate_limit` (limiteur intégré) et
  `auth_attempt` (nos compteurs). Les agents les génèrent sans les appliquer :
  c'est Cyril qui les applique.
- Un cookie `device_id` est posé au premier essai de connexion ou
  d'inscription. La toute première tentative d'un nouvel appareil n'a pas encore
  ce cookie, et un attaquant peut le supprimer : le compteur par IP sert de
  filet de sécurité.
- Une requête SQL de plus par compteur, à chaque tentative.
- Un tiers peut bloquer la connexion à un compte en multipliant les essais sur
  son identifiant, tant que son attaque continue, par fenêtres de 15 minutes.
  C'est un risque accepté.
- Un même compte a deux clés identifiant : son email et son pseudo. Le plafond
  est donc d'environ 1 920 essais par jour et par compte, et non 960. C'est
  accepté : retrouver l'id de l'utilisateur coûterait une requête de plus et
  révélerait si le compte existe.
- La table `auth_attempt` n'est pas purgée : il y a une ligne par clé, et une
  ligne expirée est réutilisée au prochain essai avec la même clé. Une purge
  viendra plus tard si besoin.
- Aucune nouvelle variable d'environnement.
