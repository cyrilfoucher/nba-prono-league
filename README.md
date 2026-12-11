# NBA Prono League

Pronostics NBA entre amis : chaque joueur choisit le vainqueur des matchs de la nuit,
marque des points et se compare aux autres dans des ligues privées, à partir des
vrais matchs et résultats de l'API BALLDONTLIE.

- **Production** : https://nba-prono-league.vercel.app
- **[Essayer la démo](https://nba-prono-league.vercel.app)** : sur la page d'accueil,
  le bouton « Essayer la démo » s'affiche pour un visiteur non connecté. Il ouvre un
  compte déjà membre d'une ligue, sans inscription.

## Présentation du projet

NBA Prono League est né d'une envie simple : pronostiquer les matchs NBA de la nuit
entre amis, sans tableur ni groupe de messagerie. Avant chaque match, on choisit le
vainqueur ; les pronostics se verrouillent au coup d'envoi, et chaque bon vainqueur
rapporte un point une fois les scores récupérés.

C'est mon projet le plus complet à ce jour, pensé comme une application en production
plutôt que comme un exercice :

- de vraies données NBA (API BALLDONTLIE), collectées automatiquement toutes les heures ;
- des comptes avec Better Auth, protégés contre les essais en rafale ;
- des ligues privées, rejointes avec le pseudo du créateur et un code d'invitation (pour
  qu'un code tapé au hasard ne vise qu'une seule ligue), et un classement qui gère les
  égalités et l'arrivée d'un joueur en cours de saison ;
- les pronostics de chaque membre d'une ligue, visibles seulement à partir du coup d'envoi
  (personne ne peut copier le choix d'un autre) ;
- des paris entre membres d'une ligue (pizzas, kebabs…) sur une période choisie par le
  créateur : le ou les derniers du classement de la période offrent l'enjeu ;
- un conseiller IA (Claude Haiku) qui propose un vainqueur pour chaque match à venir, avec
  un niveau de confiance et une explication appuyée uniquement sur les statistiques de la
  saison calculées par l'appli ; le pronostic reste toujours au choix du joueur ;
- un assistant IA qui répond en français aux questions sur ses pronos, ses ligues, ses
  paris et les équipes NBA : c'est un agent qui choisit lui-même ses outils (en lecture
  seule, avec les droits du joueur connecté), et sa réponse s'affiche au fil de l'eau ;
- une évaluation de l'assistant : une quinzaine de questions types, lancées contre la
  vraie IA, qui vérifient les outils appelés et l'absence de données interdites ;
- un serveur MCP qui ouvre les données publiques (matchs, classement NBA, équipes) aux
  outils d'IA comme Claude Desktop ou Claude Code ;
- un historique des pronostics paginé, filtrable et triable ;
- une démo accessible en un clic, réinitialisée chaque nuit.

## Captures d'écran

![Matchs du jour et saisie des pronostics](docs/screenshots/matchs.png)

![Avis de l'IA sous les matchs à venir](docs/screenshots/conseil-ia.png)

![Assistant IA : questions sur la ligue et les équipes NBA](docs/screenshots/assistant-ia.png)

![Page d'une ligue et son classement](docs/screenshots/ligue.png)

![Pari entre amis : classement, perdant provisoire et paris précédents](docs/screenshots/paris.png)

![Pronostics d'un membre de la ligue](docs/screenshots/membre.png)

![Historique des pronostics](docs/screenshots/pronos.png)

## Stack

| Domaine          | Choix                                                                     |
| ---------------- | ------------------------------------------------------------------------- |
| Monorepo         | pnpm 12 (workspaces) + Turborepo 2                                        |
| Web              | Next.js 16 (App Router), React 19                                         |
| Langage          | TypeScript strict : TypeScript 7 pour `tsc`, TypeScript 6 pour les outils |
| Base de données  | PostgreSQL chez Neon, avec Prisma 7                                       |
| Authentification | Better Auth                                                               |
| Validation       | Zod 4                                                                     |
| Ballon 3D        | three.js                                                                  |
| Tests            | Vitest                                                                    |
| Données          | API BALLDONTLIE (plan gratuit)                                            |
| IA               | Claude Haiku 5.5 (API Anthropic, SDK officiel)                            |
| Déploiement      | Vercel ; collecte, conseils IA et démo déclenchés par cron-job.org        |
| Environnement    | Node 26                                                                   |

Les raisons de ces choix sont détaillées dans les
[décisions d'architecture](#décisions-darchitecture).

## Architecture du monorepo

```
apps/web/                   Appli Next.js : pages, Server Actions, routes API
apps/mobile/                Appli mobile Expo (expo-router)
packages/core/              Logique métier pure
packages/db/                Schéma Prisma, migrations et accès aux données
packages/eslint-config/     Règles ESLint partagées
packages/typescript-config/ Configuration TypeScript partagée
docs/decisions/             Décisions d'architecture (ADR)
```

- **`apps/web`** : l'appli Next.js, c'est-à-dire les pages, les Server Actions et les
  routes API `/api/collect` (collecte des matchs) et `/api/demo/reset` (remise à zéro
  de la démo).
- **`apps/mobile`** : l'appli mobile Expo, qui réutilise la logique de `packages/core`.
- **`packages/core`** : la logique métier pure (client BALLDONTLIE, points,
  verrouillage, classements, statistiques), écrite par Cyril, sauf la génération des
  pronos de démo.
- **`packages/db`** : le schéma Prisma, les migrations et les fonctions d'accès aux
  données.
- **`packages/eslint-config`** : la configuration ESLint commune, avec lint typé.
- **`packages/typescript-config`** : les `tsconfig` de base partagés par les paquets.
- **`docs/decisions`** : les ADR, une décision d'architecture par fichier.

Le code est organisé par fonctionnalité plutôt que par type de fichier : les
fonctions, les types et les tests d'une même fonctionnalité sont rangés ensemble (par
exemple `packages/core/src/balldontlie/` ou `packages/core/src/predictions/`).

## Lancer le projet en local

### Prérequis

- Node 26
- pnpm (version indiquée dans le champ `packageManager` du `package.json`)
- PostgreSQL (par exemple une branche Neon de développement)

### Étapes

```bash
pnpm install
cp .env.example .env   # puis remplir les valeurs (voir .env.example)
pnpm db:migrate        # applique les migrations Prisma sur la base de développement
pnpm dev               # http://localhost:3000
```

### Remplir la base

Il n'y a pas de script dédié : la base se remplit en appelant les deux routes API
protégées, pendant que `pnpm dev` tourne. Les deux répondent en `GET` et attendent
l'en-tête `Authorization: Bearer <secret>`.

Le terminal ne charge pas le fichier `.env` : la variable doit être disponible dans le
shell (par exemple avec `export`), ou sa valeur remplacée directement dans la commande.

1. Récupérer les matchs depuis BALLDONTLIE :

   ```bash
   curl -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/collect
   ```

   Sans paramètre, la route récupère la veille, le jour même et les 7 jours suivants.
   Pour rattraper une période passée de la saison en cours, ajouter
   `?du=AAAA-MM-JJ&au=AAAA-MM-JJ` à l'adresse (31 jours au plus).

2. Créer la démo, **après** la collecte, car elle utilise les matchs déjà en base :

   ```bash
   curl -H "Authorization: Bearer $DEMO_RESET_SECRET" http://localhost:3000/api/demo/reset
   ```

### Lancer l'appli mobile sur son téléphone

L'appli mobile (Expo, dans `apps/mobile`) se lance à part, car Expo est interactif.
Elle tourne dans Expo Go sur un vrai téléphone, qui appelle le site lancé sur le Mac.

1. Installer l'appli **Expo Go** sur le téléphone (App Store ou Play Store).
2. Connecter le téléphone et le Mac au **même Wi-Fi**.
3. Trouver l'adresse IP du Mac sur le Wi-Fi :

   ```bash
   ipconfig getifaddr en0   # par exemple 192.168.1.20
   ```

4. Créer le fichier `apps/mobile/.env` (Expo lit le `.env` du dossier de l'appli, pas
   celui de la racine) avec cette adresse. Le téléphone ne peut pas joindre
   `localhost`, qui désigne le téléphone lui-même :

   ```bash
   EXPO_PUBLIC_API_URL=http://<IP>:3000
   ```

5. Lancer le site, puis, dans un second terminal, l'appli mobile :

   ```bash
   pnpm dev                    # le site, joignable depuis le réseau local
   pnpm --filter mobile start  # affiche un QR code
   ```

6. Scanner le QR code avec l'appareil photo (iOS) ou avec Expo Go (Android).

Au premier lancement, le pare-feu de macOS peut demander d'autoriser `node` à recevoir
des connexions : il faut accepter, sinon le téléphone ne joint pas le site. Le
fonctionnement de la connexion mobile est expliqué dans
[l'ADR 0014](docs/decisions/0014-connexion-mobile-par-jeton.md).

## Variables d'environnement

Le rôle de chaque variable et la façon d'obtenir sa valeur sont décrits dans
[.env.example](.env.example).

- `BALLDONTLIE_API_KEY`
- `DATABASE_URL`
- `DIRECT_URL`
- `CRON_SECRET`
- `BETTER_AUTH_SECRET`
- `BETTER_AUTH_URL`
- `DEMO_RESET_SECRET`
- `DEMO_PASSWORD`
- `ANTHROPIC_API_KEY`
- `ADVICE_SECRET`
- `EXPO_PUBLIC_API_URL` (dans `apps/mobile/.env`)

## Tests

Les tests utilisent Vitest, dans `packages/core`, `packages/db` et `apps/web`. Ils se
lancent depuis la racine :

```bash
pnpm test
```

Les fixtures sont de vraies réponses de BALLDONTLIE enregistrées dans des fichiers.
Les cas limites qui en dérivent (scores ou statuts modifiés) suivent les règles de
l'[ADR 0005](docs/decisions/0005-donnees-de-test-derivees-des-fixtures.md).

### Évaluation de l'assistant IA

L'évaluation pose une quinzaine de questions types à l'assistant, avec la vraie IA et le
compte de démo de la base de développement. Pour chaque question, elle vérifie les outils
appelés, les outils interdits et les textes qui ne doivent pas apparaître (une recette,
un site de paris, le pseudo d'un membre d'une autre ligue…), puis affiche le score et la
raison de chaque échec :

```bash
pnpm eval
```

Elle appelle l'API Anthropic (quelques centimes par lancement) : elle se lance à la main,
jamais dans la CI. Le score varie d'un lancement à l'autre, il se compare sur plusieurs
lancements ([ADR 0012](docs/decisions/0012-evaluation-et-serveur-mcp.md)).

## Serveur MCP

L'appli expose un serveur [MCP](https://modelcontextprotocol.io) sur `/api/mcp`, en lecture
seule et sans compte. Il ne donne accès qu'aux données publiques : matchs d'un jour,
classement NBA, équipes et statistiques d'une équipe. Aucune ligue, aucun prono, aucun
compte. Il est limité à 30 requêtes par minute et par adresse IP.

Pour le brancher dans Claude Code :

```bash
claude mcp add --transport http nba-prono https://nba-prono-league.vercel.app/api/mcp
```

Puis, dans une nouvelle conversation : « Avec le serveur nba-prono, donne-moi le
classement de la conférence Ouest. »

## Intégration continue

Le workflow [.github/workflows/ci.yml](.github/workflows/ci.yml) se lance sur chaque
pull request et sur chaque push sur `main`. Il enchaîne la vérification du formatage,
le lint, la vérification des types, les tests et le build.

En local, avant chaque commit, Husky lance lint-staged (formatage Prettier des
fichiers modifiés) et commitlint, qui vérifie que le message suit les Conventional
Commits.

## Déploiement

### Vercel

Le projet Vercel a pour Root Directory `apps/web`. La commande de build est définie
dans `apps/web/vercel.json` :

- en **production**, `pnpm db:deploy` (`prisma migrate deploy`) applique les migrations
  avant la construction ; si la migration échoue, le déploiement s'arrête ;
- les déploiements **Preview** construisent sans migrer.

Les variables à configurer dans Vercel (Settings → Environment Variables) sont celles
de la section [Variables d'environnement](#variables-denvironnement). Seule exception :
`BETTER_AUTH_URL` se renseigne en Production seulement ; en Preview, l'adresse est
construite à partir de `VERCEL_URL`, fournie par Vercel.

Les adresses Neon configurées dans Vercel sont celles de la branche `production`.

### Neon

La base a deux branches :

- `production` : utilisée par Vercel ;
- `development` : utilisée en local via le `.env` à la racine. C'est là que les
  migrations sont créées avec `pnpm db:migrate` ; elles sont appliquées en production
  au déploiement suivant.

### cron-job.org

Trois tâches appellent les routes protégées de la production :

- **collecte** sur `/api/collect`, avec `CRON_SECRET` : toutes les heures, pour le
  calendrier et les scores ;
- **remise à zéro de la démo** sur `/api/demo/reset`, avec `DEMO_RESET_SECRET` : chaque
  jour à 6 h 17 (heure de Paris), après la collecte des matchs de la nuit ;
- **conseils IA** sur `/api/advice`, avec `ADVICE_SECRET` : chaque jour à 12 h 17 (heure
  de Paris), pour les matchs des 36 heures suivantes qui n'ont pas encore de conseil.

## Décisions d'architecture

- [0001 — TypeScript 7 pour vérifier le code, TypeScript 6 pour les outils](docs/decisions/0001-typescript-7-et-typescript-6-pour-le-lint.md)
- [0002 — PostgreSQL chez Neon, avec Prisma 7](docs/decisions/0002-prisma-et-neon.md)
- [0003 — Résolution de modules « Bundler » pour packages/core et packages/db](docs/decisions/0003-resolution-bundler-pour-core-et-db.md)
- [0004 — Three.js pour le ballon 3D de l'en-tête](docs/decisions/0004-three-js-pour-le-ballon-3d.md)
- [0005 — Données de test dérivées des fixtures réelles](docs/decisions/0005-donnees-de-test-derivees-des-fixtures.md)
- [0006 — Better Auth pour les comptes](docs/decisions/0006-better-auth-pour-les-comptes.md)
- [0007 — Limite des tentatives de connexion et d'inscription](docs/decisions/0007-limite-des-tentatives-de-connexion.md)
- [0008 — Limite du changement de mot de passe et de la suppression de compte](docs/decisions/0008-limite-changement-mot-de-passe-et-suppression.md)
- [0009 — Compte de démo](docs/decisions/0009-compte-de-demo.md)
- [0010 — Fournisseur d'IA pour les conseils de match](docs/decisions/0010-fournisseur-ia-pour-les-conseils.md)
- [0011 — Assistant IA : outils, boucle d'agent et streaming](docs/decisions/0011-assistant-ia-outils-et-streaming.md)
- [0012 — Évaluation de l'assistant et serveur MCP](docs/decisions/0012-evaluation-et-serveur-mcp.md)
- [0013 — Expo et Metro pour l'appli mobile](docs/decisions/0013-expo-et-metro-pour-l-appli-mobile.md)

## Ma façon de travailler

Je suis en reconversion vers le développement depuis mai 2026. Avant, j'ai été tourneur
et programmeur sur machines à commande numérique, puis technicien d'assemblage de moteurs
d'avion : deux métiers où l'on suit des procédures strictes et où l'on vérifie tout avant
de valider. J'ai mené ce projet avec la même rigueur, comme en entreprise :

- chaque évolution part d'un ticket GitHub avec des critères d'acceptation, avance sur
  sa propre branche, passe par une pull request et la CI, puis est fusionnée ;
- chaque choix technique qui engage le projet est consigné dans un ADR
  ([`docs/decisions/`](docs/decisions/)) ;
- rien n'est fusionné sans avoir été vérifié dans le navigateur, puis en production.

J'ai aussi voulu apprendre à travailler avec des agents IA, comme cela se fait de plus en
plus en équipe. J'écris moi-même la logique métier de `packages/core` : règles de
pronostic, classements, statistiques et validation. Des agents spécialisés (Claude Code)
s'occupent de la configuration, de l'interface, des tests et de la relecture, à partir de
demandes que je rédige et dont je relis le résultat. Les règles qu'ils suivent sont dans
[`CLAUDE.md`](CLAUDE.md).

Ce projet m'a surtout appris à découper un besoin en étapes vérifiables, à justifier mes
choix, et à garder la main sur un code que je n'écris pas toujours seul : relire un plan,
repérer ce qui manque et trancher.

## Licence

MIT
