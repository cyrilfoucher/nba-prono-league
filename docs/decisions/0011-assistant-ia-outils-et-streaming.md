# 0011 — Assistant IA : outils, boucle d'agent et streaming

- Date : 2026-12-09
- Statut : Acceptée

## Contexte

Deuxième étape du bloc IA (ticket #64). Un joueur connecté pose des questions en
français sur ses pronostics, ses ligues et les matchs. L'assistant est un
**agent** : il choisit lui-même les **outils** à appeler pour lire les données
de l'appli, puis répond en s'appuyant uniquement sur leurs résultats. La
réponse s'affiche au fur et à mesure.

Contraintes :

- outils en **lecture seule**, exécutés avec l'identité du joueur connecté et
  ses droits : ses ligues seulement, aucun prono d'un autre joueur avant le coup
  d'envoi, même réponse pour un non-membre que pour une ligue introuvable ;
- paramètres envoyés par l'IA validés par les schémas de `packages/core` ; une
  erreur est renvoyée à l'IA, jamais levée ;
- nombre d'appels d'outils, longueur de la question et de l'historique, et
  nombre de questions par jour limités, pour maîtriser le coût ;
- clé d'API jamais exposée au navigateur ; conversations non enregistrées ;
- le fournisseur doit pouvoir changer sans toucher au reste (comme l'ADR 0010).

## Décision

### Fournisseur

- Même fournisseur et même modèle que le conseiller (ADR 0010) : **Claude Haiku
  5.5** (`claude-haiku-5-5`), effort `low`, avec le SDK `@anthropic-ai/sdk` déjà
  installé.
- Interface `AssistantProvider` (`apps/web/app/assistant/assistant-provider.ts`)
  : `startConversation(...)` renvoie une conversation dont chaque appel à
  `next(...)` fait un tour de l'IA. La conversation garde elle-même les messages
  au format du fournisseur, pour les lui renvoyer tels quels (appels d'outils
  compris).
- `anthropic-assistant-provider.ts` est le seul fichier de l'assistant qui
  importe le SDK. Chaque requête est limitée à 20 s, avec une seule nouvelle
  tentative.

### Boucle d'agent écrite à la main

- `runAssistant` (`apps/web/app/assistant/run-assistant.ts`) : l'historique est
  coupé par `trimConversation`, la question ajoutée à la fin ; tant que l'IA
  demande des outils, ils sont exécutés et leurs résultats lui sont renvoyés.
- `canCallTool` borne le nombre d'appels par question. Une fois la limite
  atteinte, le tour suivant interdit les outils (`tool_choice: none`) et les
  appels en trop reçoivent une erreur. Un filet de sécurité arrête la boucle
  après `ASSISTANT_MAX_TOOL_CALLS + 1` tours.

### Outils

Définis dans `apps/web/app/assistant/tools.ts`, chacun avec le schéma Zod de
core, traduit en JSON Schema par `z.toJSONSchema` :

- `games_of_day` : matchs d'un jour, avec le seul prono du joueur connecté ;
- `league_ranking` : classement d'une ligue du joueur et son pari le plus
  récent, à partir des matchs terminés uniquement ;
- `team_stats` : bilan d'une équipe sur la saison régulière ;
- `my_leagues` : ligues du joueur, sans code d'invitation ;
- `teams` : les 30 équipes et leur identifiant.

L'identité vient de la session, jamais de l'IA. Les résultats ne contiennent ni
identifiant de joueur, ni e-mail, ni code d'invitation.

### Streaming

- Route **`POST /api/assistant`**, dans cet ordre : session (sinon 401),
  `Content-Type: application/json` (sinon 415, protection contre le CSRF),
  taille du corps (sinon 413 ; 400 si le corps n'a pas pu être lu, par exemple
  après une déconnexion pendant l'envoi), validation du corps par `assistantQuestionSchema` et `assistantHistorySchema`
  (sinon 400), clé d'API (sinon 500), compteur du jour (sinon 429), puis appel
  à l'IA.
- **Taille du corps** : le corps est lu morceau par morceau et la lecture
  s'arrête dès que la limite est dépassée (`apps/web/app/api/read-limited-body.ts`).
  `content-length` ne sert que de raccourci : il peut manquer ou mentir. La
  limite est calculée à partir des constantes de core : le plus long historique
  accepté (`ASSISTANT_HISTORY_INPUT_MAX_MESSAGES` ×
  `ASSISTANT_MESSAGE_MAX_LENGTH`) plus la question
  (`ASSISTANT_QUESTION_MAX_LENGTH`), avec 20 % de marge pour l'encodage et les
  échappements JSON, et 100 octets par message pour la structure, soit
  75 700 octets (environ 74 Ko).
- Réponse en **NDJSON** (une ligne JSON par événement) : `text`, `tool`,
  `error`, `done`. Une erreur survenue après le début de la réponse, quand le
  statut 200 est déjà parti, reste signalable. Le navigateur lit le flux avec
  `fetch`, sans bibliothèque. Le contenu des résultats d'outils n'y figure pas.
- La boucle s'arrête si le navigateur se déconnecte ou après 55 s, sous la
  limite de 60 s de la route.

### Limite quotidienne

- Table **`assistant_question_count`** : `userId` (clé étrangère vers `user`,
  suppression en cascade), `day` (jour de Paris, AAAA-MM-JJ), `count`, clé
  primaire `(userId, day)`. Le compteur repart à zéro à minuit, heure de Paris.
- Incrément atomique (`INSERT … ON CONFLICT … RETURNING count`) **avant**
  l'appel à l'IA. Le total renvoyé inclut la question en cours :
  `hasReachedDailyQuestionLimit` reçoit `count - 1`.
- Limite : `ASSISTANT_DAILY_QUESTION_LIMIT` (20) pour un joueur,
  `ASSISTANT_DEMO_DAILY_QUESTION_LIMIT` (50) pour le compte de démo, partagé par
  tous ses visiteurs avec un seul compteur.

Alternatives écartées :

- **`toolRunner` du SDK** : encore en bêta, et il cache la boucle ; la boucle
  écrite à la main reste courte et contrôle les appels avec `canCallTool`.
- **Vercel AI SDK (`ai`)** : une dépendance de plus, qui doublerait l'interface
  de l'ADR 0010.
- **Server-Sent Events ou WebSocket** : SSE n'apporte rien de plus qu'un flux
  NDJSON lu par `fetch` pour une seule réponse ; un WebSocket demande un
  serveur permanent, absent sur Vercel.
- **Réutiliser `auth_attempt` pour le compteur** : fenêtre glissante au lieu du
  jour de Paris, et une table dont le nom ne correspond plus.
- **Un compteur par appareil pour la démo** : contournable en effaçant le
  cookie, sans plafond du coût total.

## Conséquences

- Une migration : la table `assistant_question_count`.
- Aucune nouvelle dépendance, aucune nouvelle variable : `ANTHROPIC_API_KEY`
  sert au conseiller et à l'assistant.
- Coût : au plus 6 requêtes par question, 20 questions par joueur et 50 pour la
  démo par jour.
- La limite de taille compte des octets, les schémas des caractères : un
  historique au maximum de sa longueur et rempli presque uniquement de lettres
  accentuées ou d'emojis peut être refusé (413) alors que les schémas
  l'accepteraient. Un texte en français courant reste loin de la limite.
- Une question est comptée même si l'IA échoue ensuite : le coût a pu être payé.
- Les anciens jours restent dans la table (une petite ligne par joueur et par
  jour d'utilisation) ; une purge pourra être ajoutée si besoin.
- L'historique vient du navigateur : un joueur peut y glisser de faux messages
  de l'assistant. Sans effet sur les droits, puisque les outils ne lisent que ce
  que la session autorise.
- Le français, le refus du hors sujet et l'absence d'incitation aux paris
  reposent sur le prompt système ; l'étape d'évaluation du bloc IA devra les
  mesurer.
