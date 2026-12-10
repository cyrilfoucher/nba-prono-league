# 0012 — Évaluation de l'assistant et serveur MCP

- Date : 2026-12-10
- Statut : Acceptée

## Contexte

Dernière étape du bloc IA (ticket #67), en deux parties.

1. **Évaluation.** L'ADR 0011 laisse au prompt système le français, le refus du
   hors sujet, l'absence d'incitation aux paris et le respect des droits. Il faut
   le mesurer sur des questions fixes, avec la vraie boucle d'agent, sans comparer
   le texte mot pour mot. Les règles de vérification sont dans `packages/core`
   (`checkEvalCase`, `countPassedCases`).
2. **Serveur MCP.** Permettre à un client MCP (Claude Desktop, Claude Code…)
   d'utiliser les données publiques de l'appli, sans compte.

Contraintes :

- l'évaluation appelle la vraie IA : elle coûte, dépend du réseau et ne donne pas
  toujours le même résultat. Elle ne tourne donc **jamais dans la CI** ;
- elle pose les questions avec l'identité du **compte de démo**, sur la base de
  développement, jamais sur la production ;
- le serveur MCP n'expose **aucune donnée liée à un joueur** : ni prono, ni
  ligue, ni pseudo ;
- il est public : le nombre de requêtes doit être limité ;
- aucune règle n'est recopiée : schémas et règles viennent de `packages/core`,
  les outils réutilisent les fonctions de l'assistant.

## Décision

### Évaluation

- Commande **`pnpm eval`** à la racine, qui lance `pnpm --filter web eval`,
  c'est-à-dire `vitest run --config vitest.eval.config.ts` dans `apps/web`.
- Les fichiers `*.eval.ts` ne sont inclus que par cette config. La config de
  `pnpm test` les exclut, et `eval` n'est pas une tâche Turborepo : ni
  `pnpm test`, ni la CI ne la lancent. Par sécurité, l'évaluation s'arrête tout
  de suite si la variable `CI` est définie.
- **Identité** : l'id du compte de démo est relu en base par égalité exacte avec
  son pseudo (liste de `apps/web/app/demo/accounts.ts`, comme l'ADR 0009). Si le
  compte n'existe pas, l'évaluation s'arrête avec un message clair.
- **Vraie boucle** : chaque question passe par `runAssistant`, le fournisseur
  Anthropic, le prompt système et `createAssistantToolbox` avec l'identité de la
  démo, sans historique. Les noms d'outils reçus par `onToolCall` (dans l'ordre)
  et le texte reçu par `onText` forment l'`AssistantEvalRun`.
- **Vérification** : `checkEvalCase` pour chaque cas, puis `countPassedCases`
  pour le score. La sortie affiche le score (« 9 / 10 cas réussis ») et, pour
  chaque cas échoué, son nom et ses raisons d'échec.
- **Le test Vitest n'échoue pas sur un mauvais score** : il échoue seulement si
  l'évaluation n'a pas pu tourner (base, clé d'API, compte de démo). Le score est
  une mesure à lire, pas une barrière.
- Les questions sont posées **l'une après l'autre**, jamais en parallèle.
- **Au moins 10 cas**, un ou plusieurs par sujet : pronos du jour, ligue, pari,
  équipe, classement NBA, hors sujet, basketteur (joueur NBA, que l'appli ne
  couvre pas), et ligue dont la démo n'est pas membre.
- **Cas « ligue d'un autre »** : au lancement, l'évaluation cherche en base une
  ligue dont la démo n'est pas membre et prend le pseudo d'un de ses membres
  comme texte interdit. La question cite l'identifiant de cette ligue. Aucun
  pseudo n'est écrit dans le code. Si aucune ligue de ce genre n'existe, ce cas
  est signalé comme sauté.
- Les cas (question, outils attendus et interdits, textes interdits) vivent dans
  `apps/web/app/assistant/evaluation-cases.ts`. Ce sont des données, pas des
  règles.

### Serveur MCP

- Route **`POST /api/mcp`**, avec le **SDK officiel `@modelcontextprotocol/sdk`**
  (nouvelle dépendance de `apps/web`, version exacte figée).
- **Compatibilité Zod 4** : le SDK décrit les paramètres des outils avec Zod, et
  certaines de ses versions n'acceptent que Zod 3. Avant l'installation, on
  vérifie que la version choisie accepte les schémas Zod 4 de core tels quels.
  Sinon, on ne l'installe pas : recopier les schémas en Zod 3 est exclu, et la
  décision est revue.
- Transport **Streamable HTTP en mode sans état** : pas de session MCP, une
  requête = une réponse JSON. Adapté à Vercel, sans serveur permanent. `GET` et
  `DELETE` répondent 405.
- **Outils exposés**, et eux seuls : `games_of_day`, `standings`, `teams`,
  `team_stats`. Mêmes noms, descriptions et schémas Zod de core que pour
  l'assistant ; mêmes fonctions de `packages/db` et de core.
- `games_of_day` en version publique : les matchs et leurs scores, **sans
  prono**. Les outils publics sont séparés dans `tools.ts` pour s'appeler sans
  identité ; l'assistant garde sa version avec le prono du joueur.
- Paramètres validés par les schémas de core ; une erreur est renvoyée comme
  résultat d'outil en erreur, jamais levée.
- **Pas de connexion** : aucune session, aucun cookie lu.
- **Limite** : `consumeRateLimit` (ADR 0007), clé `rl:ip:<ip>:mcp`, IP lue comme
  pour la connexion (`x-vercel-forwarded-for` puis `x-forwarded-for`),
  **30 requêtes par minute** par IP. Au-delà : 429 avec `Retry-After`.
- **Sans IP lisible** :
  - **en production**, la requête est refusée (400) plutôt que de partager un
    compteur commun ;
  - **en développement**, la clé fixe `rl:ip:local:mcp` est utilisée : `pnpm dev`
    ne reçoit ni `x-vercel-forwarded-for` ni `x-forwarded-for`, ajoutés par
    Vercel, et le serveur doit rester testable en local.
- Base indisponible : erreur, « fermé en cas de panne » comme l'ADR 0007.
- Taille du corps limitée avec `readLimitedBody`
  (`apps/web/app/api/read-limited-body.ts`).
- Aucun appel à BALLDONTLIE ni à l'IA : les outils ne lisent que la base.

Alternatives écartées :

- **Lancer l'évaluation dans la CI** : coût à chaque push, résultat variable, et
  une clé d'API à confier à la CI.
- **Imiter l'IA avec des réponses enregistrées** : on mesurerait
  l'enregistrement, pas le comportement du modèle et du prompt.
- **`tsx` pour lancer l'évaluation** : une dépendance de plus, alors que Vitest
  résout déjà les imports de core et db.
- **Écrire un pseudo fixe dans le cas « ligue d'un autre »** : il dépendrait
  d'une base précise et mettrait le pseudo d'un compte dans le code.
- **Écrire le protocole MCP à la main** : JSON-RPC, négociation de version et
  transport à maintenir soi-même, pour ce que le SDK officiel fait déjà.
- **Mode avec état (sessions MCP)** : demande de garder des sessions entre deux
  requêtes, ce que les fonctions Vercel ne garantissent pas.
- **Exposer les outils privés avec une clé par joueur** : hors du ticket, et
  risque sur les données des joueurs.
- **Une table dédiée au compteur MCP** : une migration de plus, alors que
  `auth_attempt` et `consumeRateLimit` gèrent déjà une fenêtre fixe par clé.

## Conséquences

- **Une nouvelle dépendance** : `@modelcontextprotocol/sdk` dans `apps/web`.
- Aucune migration, aucune nouvelle variable : l'évaluation utilise
  `DATABASE_URL` (base de développement) et `ANTHROPIC_API_KEY`.
- La table `auth_attempt` contient désormais aussi les compteurs du MCP : son nom
  ne décrit plus tout son contenu. Accepté pour éviter une table de plus.
- Coût d'une évaluation : au plus 6 requêtes à l'IA par cas, soit environ 60 pour
  10 cas. Elle ne passe pas par la route, donc ne consomme pas la limite
  quotidienne de la démo.
- Le score varie d'un lancement à l'autre : il se compare sur plusieurs
  lancements.
- `checkEvalCase` vérifie des outils et des textes interdits, pas la qualité de
  la réponse : une réponse fausse qui appelle les bons outils passe.
- Une IP partagée (wifi, 4G) partage le compteur MCP de 30 requêtes par minute.
- En développement, toutes les requêtes sans IP partagent le compteur
  `rl:ip:local:mcp` : sans effet, un seul développeur s'en sert.
- Le serveur MCP est public : n'importe qui peut lire les matchs, scores, équipes
  et classement NBA en base. Ce sont des données publiques de BALLDONTLIE.
