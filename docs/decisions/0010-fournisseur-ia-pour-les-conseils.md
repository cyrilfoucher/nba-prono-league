# 0010 — Fournisseur d'IA pour les conseils de match

- Date : 2026-12-08
- Statut : Acceptée

## Contexte

Le conseiller IA donne, pour chaque match à venir, un avis : le vainqueur
probable, un niveau de confiance et une courte explication. Il ouvre le bloc IA
de la version en cours (conseiller, puis assistant avec outils, puis évaluation
et serveur MCP).

Contraintes :

- l'avis s'appuie **uniquement** sur les statistiques réelles calculées par
  `buildAdvicePrompt` (`packages/core/src/advice/team-stats.ts`) : l'IA ne doit
  rien inventer ;
- réponses **en français**, et **jamais d'incitation à parier de l'argent** ;
- une réponse mal formée ne doit jamais arriver en base ;
- le coût doit rester très faible : c'est un projet personnel ;
- le fournisseur doit pouvoir changer sans toucher au reste du code.

## Décision

### Fournisseur et modèle

- **Claude Haiku 5.5** (`claude-haiku-5-5`), le plus petit modèle actuel
  d'Anthropic, appelé avec le SDK officiel **`@anthropic-ai/sdk`** (version
  exacte `1.17.0`, dans `apps/web`).
- Effort `low` : la tâche est courte et ne demande pas de longue réflexion.
- La clé vient de la variable `ANTHROPIC_API_KEY`. Elle n'est lue que sur le
  serveur.

### Interface `AdviceProvider`

- `apps/web/app/advice/advice-provider.ts` définit l'interface :
  `model` (le nom du modèle, enregistré avec chaque conseil) et
  `requestAdvice(prompt)`, qui renvoie le texte brut de la réponse, ou `null` si
  l'IA refuse de répondre ou si sa réponse est coupée.
- `apps/web/app/advice/anthropic-provider.ts` est la seule implémentation et le
  seul fichier qui importe le SDK. Changer de fournisseur revient à écrire une
  autre implémentation ; la route, la validation et les tests n'en dépendent
  pas.
- Chaque requête est limitée à 10 s, avec une seule nouvelle tentative
  automatique du SDK (au lieu de 10 minutes et 2 tentatives par défaut). Ainsi
  un match prend au pire environ 40 s, sous la limite de 60 s de la route.

### Sortie JSON imposée, puis validée

- Le schéma `gameAdviceSchema` (`packages/core/src/advice/advice-schema.ts`) est
  transmis à l'API par `zodOutputFormat` (sorties structurées) : le modèle est
  contraint de répondre avec un JSON de cette forme.
- La réponse est **validée quand même** par `gameAdviceSchema.safeParse` dans
  `generateAdvice` (`apps/web/app/advice/generate-advice.ts`). Les sorties
  structurées garantissent la forme, pas toutes les règles du schéma, comme la
  longueur de l'explication (20 à 280 caractères).
- Une réponse refusée par le schéma, illisible, coupée ou refusée par l'IA est
  **retentée une seule fois**, puis abandonnée : le match reste sans conseil.
- Le prompt système, fixe, impose le français, l'usage exclusif des
  statistiques fournies et l'interdiction de parler d'argent, de cotes ou de
  mises.

### Génération quotidienne, mise en cache en base

- Route **`GET /api/advice`**, sur le modèle de `/api/collect` : secret
  `ADVICE_SECRET` dans l'en-tête `Authorization: Bearer <secret>`, comparé en
  temps constant. Ce secret est différent de `CRON_SECRET` et de
  `DEMO_RESET_SECRET`.
- Appelée **une fois par jour** par cron-job.org.
- Elle traite les matchs `scheduled` qui commencent dans les **36 prochaines
  heures** et n'ont pas encore de conseil (`getGamesNeedingAdvice`). La fenêtre
  glissante remplace le jour de Paris : les matchs commencent souvent entre 1 h
  et 4 h du matin à Paris et seraient déjà joués quand leur jour arrive.
- Les matchs sont traités **en parallèle** (`Promise.allSettled`). Un échec est
  compté et journalisé (nom et statut de l'erreur seulement), sans bloquer les
  autres. La route renvoie `{ generated, failed }`.
- Chaque conseil est enregistré dans la table **`game_advice`**, un seul par
  match (clé `gameId`), avec le modèle qui l'a produit. Les pages liront cette
  table : **l'IA n'est jamais appelée à l'affichage**.

Alternatives écartées :

- **Appeler l'IA à chaque affichage** : coût et délai multipliés par le nombre
  de visiteurs, et un avis qui pourrait changer d'une visite à l'autre.
- **Un modèle plus gros (Sonnet, Opus)** : bien plus cher pour une tâche courte
  et très encadrée.
- **Appels HTTP écrits à la main avec `fetch`** : plus de code à maintenir, sans
  erreurs typées ni nouvelles tentatives automatiques.
- **Texte libre analysé après coup** : fragile ; la sortie structurée, puis la
  validation par le schéma, rejettent tout ce qui n'a pas la bonne forme.
- **Le SDK appelé directement dans la route** : changer de fournisseur ou
  tester sans réseau obligerait à réécrire la route.

## Conséquences

- Deux nouvelles dépendances dans `apps/web` : `@anthropic-ai/sdk` et `zod`
  (même version que dans `packages/core`, requise par `zodOutputFormat`).
- Deux nouvelles variables : `ANTHROPIC_API_KEY` et `ADVICE_SECRET`, en local et
  sur Vercel, déclarées dans `globalEnv` de `turbo.json` et décrites dans
  `.env.example`.
- Une migration : l'enum `AdviceConfidence` et la table `game_advice`.
- Une tâche cron-job.org de plus, une fois par jour.
- Coût estimé : une requête par match et par jour (deux au plus en cas de
  nouvelle tentative), soit environ 7 à 15 requêtes courtes par jour au tarif
  de Haiku 5.5.
- Un match dont le conseil a échoué est retenté à chaque appel de la route
  pendant 36 h. Avec un appel par jour, c'est au plus deux fois. Un cron plus
  fréquent multiplierait les requêtes pour un match qui échoue toujours.
- Seule la forme de la réponse est vérifiée par le code. Le français, l'absence
  d'invention et l'absence d'incitation aux paris reposent sur le prompt
  système ; l'étape d'évaluation du bloc IA devra les mesurer.
- Un match sans conseil (échec, ou match ajouté moins de 36 h avant son début et
  après le dernier appel) n'en aura simplement pas : l'interface devra prévoir
  ce cas.
