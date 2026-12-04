# 0009 — Compte de démo

- Date : 2026-12-03
- Statut : Acceptée

## Contexte

Un visiteur, souvent un recruteur, doit pouvoir voir l'application remplie en un
clic, sans créer de compte : des matchs, des pronostics, une ligue avec un
classement. Les données doivent rester réelles (matchs et résultats de
BALLDONTLIE) et aucune donnée n'est saisie à la main.

Contraintes :

- plusieurs visiteurs utilisent le même compte : ce qu'ils changent doit
  disparaître régulièrement ;
- ce compte partagé ne doit pas pouvoir être détourné : changement de mot de
  passe, suppression, ligues créées ou rejointes ;
- la remise à zéro ne doit jamais toucher aux données des vrais joueurs.

## Décision

### Accès

- Un **compte de démo** (pseudo `Demo`) dont le mot de passe vient de la
  variable `DEMO_PASSWORD`. Il n'est jamais affiché ni envoyé au navigateur.
- La Server Action **`signInDemo`** (`apps/web/app/accounts/actions.ts`) lit
  `DEMO_PASSWORD` sur le serveur, connecte le compte avec `signInUsername`, puis
  redirige vers l'accueil. Elle est appelée par le bouton « Essayer la démo ».
  Si la variable manque ou si la démo n'a pas encore été créée, elle renvoie
  « La démo n'est pas disponible pour le moment. » et écrit l'erreur dans les
  logs.
- La connexion passe par le hook `before` de Better Auth, donc par le limiteur
  de l'ADR 0007, qui compte aussi les connexions réussies.
- **Pas de compteur par identifiant pour le compte de démo** : quand
  l'identifiant saisi, sans espaces autour et en minuscules, est exactement le
  pseudo ou l'e-mail du compte de démo (`isDemoSignInIdentifier` dans
  `apps/web/app/demo/accounts.ts`, appelée par `readBodyIdentifier` dans
  `apps/web/app/accounts/rate-limit.ts`), ce compteur n'est pas créé. Égalité
  exacte, jamais de motif. Les compteurs par appareil et par IP restent actifs.
- Raison : l'accès à la démo est public grâce au bouton, donc ce compteur ne
  protège rien pour ce compte. Comme il est commun à tous les visiteurs, il
  permettrait en revanche à n'importe qui de bloquer la démo pour tout le monde :
  il suffirait de quelques connexions réussies, ou de 10 mauvais mots de passe
  en 15 minutes.
- **Règle : `DEMO_PASSWORD` ne sert nulle part ailleurs**, ni pour un autre
  compte de l'appli, ni pour un autre service. Ce mot de passe n'a pas la
  protection du compteur par identifiant : le réutiliser ailleurs exposerait cet
  autre compte.

### Réinitialisation

- Route **`GET /api/demo/reset`**, sur le modèle de `/api/collect` : secret
  `DEMO_RESET_SECRET` dans l'en-tête `Authorization: Bearer <secret>`, comparé en
  temps constant ; réponse 500 si une variable manque, 401 si le secret est
  faux. Le secret est différent de `CRON_SECRET` : la fuite de l'un ne donne pas
  accès à l'autre route.
- Appelée **une fois par jour par cron-job.org, en production seulement**.
- **Repérage par une liste fixe de pseudos** (`apps/web/app/demo/accounts.ts`) :
  le compte de démo et 5 joueurs fictifs. Les ids sont relus en base par
  égalité exacte avec ces pseudos, puis toutes les suppressions filtrent sur ces
  ids. Jamais de motif (`startsWith`, `LIKE`, expression régulière, domaine de
  l'e-mail) : un motif pourrait désigner le compte d'un vrai joueur au pseudo
  ressemblant, et la remise à zéro effacerait ses pronostics.
- Ces pseudos et leurs e-mails sont **réservés** : le hook d'inscription refuse
  « Ce pseudo est déjà pris. » pour un pseudo de démo et « Un compte existe déjà
  avec cet e-mail. » pour un e-mail de démo (égalité exacte, en minuscules,
  valeurs prises dans `apps/web/app/demo/accounts.ts`).
- **Garde-fou** : si un compte trouvé par un pseudo de démo n'a pas exactement
  l'e-mail `.invalid` attendu pour ce pseudo, la remise à zéro lève une erreur
  et toute la transaction est annulée. Aucun vrai compte n'est repris, aucun mot
  de passe n'est écrasé. La route répond 500 avec un message qui ne cite ni
  pseudo ni e-mail, et ne journalise que le nom et le code de l'erreur, jamais
  l'objet complet.
- Tout se fait dans **une seule transaction** Prisma, pour que la démo ne soit
  jamais à moitié réinitialisée :
  1. chaque compte de la liste est créé s'il n'existe pas, sinon son nom et son
     pseudo sont remis aux valeurs de la liste ; les e-mails sont en `.invalid`,
     un domaine réservé qui ne reçoit jamais de courrier ;
  2. le mot de passe du compte de démo est haché avec `hashPassword` de
     `better-auth/crypto` (le hachage par défaut de Better Auth) et réécrit à
     chaque fois, dans une ligne `account` au format de l'inscription
     (`providerId: "credential"`, `accountId` égal à l'id du compte). Un
     changement de `DEMO_PASSWORD` est ainsi pris en compte. Les joueurs fictifs
     n'ont pas de ligne `account` : personne ne peut se connecter avec eux ;
  3. sont effacés : les pronostics de ces comptes, leurs adhésions à toutes les
     ligues, et les ligues dont ils sont créateurs ;
  4. la ligue de démo est recréée : créateur = un joueur fictif (le visiteur
     n'a donc pas les droits de gestion), membres = le compte de démo et les
     joueurs fictifs, arrivés au début de la saison pour que le classement
     compte tous les matchs ;
  5. le compte de démo et chaque joueur fictif ont un pronostic sur chaque match
     **terminé** de la saison en base, insérés en une fois (`createMany`). Le
     compte de démo en reçoit aussi, avec un taux de réussite de 58 %, pour que
     son bilan, son historique et le classement de la ligue ne soient pas vides.
     Les matchs à venir restent au visiteur : c'est lui qui les pronostique, et
     la remise à zéro suivante efface ces pronostics, comme tout ce qu'il a
     changé.
- Ne sont **jamais** effacés : un autre compte, le pronostic d'un autre compte,
  une ligue créée par un autre compte, un match, une équipe, les comptes de démo
  eux-mêmes, les sessions.
- **Pronostics déterministes** : `getDemoPick` de `@repo/core` donne toujours le
  même choix pour un même joueur et un même match, avec un taux de réussite
  propre à chaque compte (58 % pour le compte de démo, 48 à 70 % pour les
  joueurs fictifs, tous différents). Seuls les matchs terminés en
  reçoivent : leur résultat ne bouge plus, donc un pronostic déjà visible ne
  change jamais d'une remise à zéro à l'autre. Sur un match à venir, le choix
  serait tiré sans résultat, puis recalculé une fois le match terminé, et
  pourrait changer de camp.
- Aucun appel à BALLDONTLIE : la route n'utilise que les matchs déjà en base.
- Délai de la transaction : 30 s au lieu de 5 s par défaut, pour environ 7 900
  pronostics en fin de saison (6 comptes × ~1 320 matchs, play-in et playoffs
  compris), soit 24 000 à 32 000 valeurs selon que Prisma envoie ou non
  `createdAt`, sous la limite de 65 535 de PostgreSQL. Ils sont insérés par
  `createMany`, que Prisma découpe lui-même si besoin, avec une vingtaine de
  petites requêtes : 1 à 3 s en temps normal, avec une large marge si Neon est
  lent.
- Durée maximale de la route : `maxDuration = 60` s, déclarée dans la route pour
  ne pas dépendre du réglage du projet Vercel (10 s par défaut sans Fluid
  Compute, ce qui couperait la fonction avant le délai de la transaction).

### Limites du compte de démo

- Sont refusés au compte de démo, avec un message neutre : le changement de mot
  de passe, la suppression du compte, la création d'une ligue, l'adhésion à
  une ligue, et la gestion des sessions. Les pronostics restent autorisés.
- Le compte est reconnu par le champ `username` de la session (pseudo en
  minuscules), jamais par le nom affiché.
- Le refus est fait **côté serveur, à deux endroits** :
  - dans les **Server Actions** (`profil/actions.ts`, `ligues/actions.ts`), avant
    tout accès en base autre que la lecture de la session, pour renvoyer un
    message clair au formulaire ;
  - dans le **hook `before` de Better Auth** pour `/change-password` et
    `/delete-user`, parce que ces routes sont aussi exposées par
    `/api/auth/[...all]` : un appel direct contournerait l'action. Le refus est
    fait avant le limiteur de l'ADR 0008 : il ne vérifie aucun mot de passe.
- **Sessions** : le hook refuse aussi au compte de démo `/list-sessions` (GET),
  `/revoke-session`, `/revoke-sessions` et `/revoke-other-sessions` (POST), les
  chemins exacts de better-auth 1.7.29. Le hook `before` s'applique à toutes les
  routes, quelle que soit la méthode. Raison : le compte est partagé.
  `/list-sessions` renverrait les sessions de tous les visiteurs (IP,
  navigateur, token), et les routes `/revoke-*` permettraient de déconnecter les
  autres. L'appli n'a pas d'écran pour ces routes : le refus dans le hook suffit.
- La création et l'adhésion à une ligue n'existent que dans les Server Actions :
  le refus y suffit.
- Dans l'interface, les pages `/ligues/creer`, `/ligues/rejoindre` et
  `/ligues/rejoindre/[code]` affichent au compte de démo un bouton désactivé,
  avec une explication. Sur `/ligues/rejoindre/[code]`, aucun essai d'adhésion
  n'est compté pour le compte de démo.
- **La ligue de démo est fermée aux vrais comptes.** Son code d'invitation est
  masqué dans l'interface. La ligue de démo est repérée par le `username` exact
  de son créateur (`creatorUsername` de `getLeagueForMember`, la colonne
  `username` et jamais le nom affiché), comparé à la liste des pseudos de démo :
  ni par son nom, ni par un motif.
- Le masquage ne suffit pas : le code peut être deviné ou connu autrement. La
  vraie protection est le refus dans `joinLeagueAction`, qui refuse l'adhésion à
  toute ligue dont le créateur est un compte de démo, avec le message « La ligue
  de démo est réservée aux comptes de démo. ». Ce refus vient après le compteur
  d'adhésions, pour qu'un essai refusé compte comme les autres.
- Quitter une ligue n'existe pas encore dans l'appli. Quand cette action sera
  créée, elle devra refuser le compte de démo de la même façon.

Alternatives écartées :

- **Comptes de démo repérés par un motif** (préfixe du pseudo, domaine de
  l'e-mail) : risque d'effacer les données d'un vrai joueur.
- **Un compte de démo par visiteur** : des comptes à purger, et une ligue vide
  pour chacun.
- **Mot de passe affiché sur la page** : n'importe qui pourrait l'utiliser
  ailleurs que par le bouton, et il faudrait le changer pour le retirer.
- **Pronostics tirés avec `Math.random()`** : la démo changerait à chaque remise
  à zéro, et les tests seraient impossibles à écrire.
- **Refus seulement dans les Server Actions** : un appel direct à
  `/api/auth/change-password` ou `/api/auth/delete-user` passerait.

## Conséquences

- Deux nouvelles variables : `DEMO_RESET_SECRET` et `DEMO_PASSWORD`, en local et
  sur Vercel, déclarées dans `globalEnv` de `turbo.json`. `DEMO_PASSWORD` doit
  respecter les règles des mots de passe (12 à 128 caractères), sinon la route
  répond 500, et ne doit servir nulle part ailleurs.
- Une tâche cron-job.org de plus, en production.
- Un match joué depuis la dernière remise à zéro n'a pas encore de pronostics
  générés (compte de démo et joueurs fictifs) : ils apparaissent à la remise à
  zéro suivante, au plus tard le lendemain. Les matchs à venir n'en ont jamais.
- Le prono qu'un visiteur a saisi sur un match terminé depuis est remplacé par
  le prono généré à la remise à zéro suivante.
- Aucune migration : le schéma actuel suffit.
- Le champ `isDemo` de `CurrentUser` (`apps/web/app/accounts/session.ts`) permet
  aux pages de désactiver les boutons concernés.
- Supprimer une ligue créée par un compte de démo supprime aussi, par cascade,
  toutes ses adhésions. Comme un vrai compte ne peut pas rejoindre la ligue de
  démo, ces adhésions sont toutes celles de comptes de démo : la remise à zéro
  ne touche jamais l'adhésion d'un vrai joueur.
- Une adhésion coûte une lecture de plus en base (le créateur de la ligue), avant
  la transaction de `joinLeague`.
- Limite de connexion : plusieurs visiteurs peuvent se connecter à la démo en
  même temps sans se bloquer. Les essais sur le compte de démo restent limités
  par appareil (5 par 5 minutes) et par IP (20 par 15 minutes) : un visiteur
  ou une IP qui en abuse ne bloque que lui-même.
- Si un compte existant porte l'un des pseudos de démo sans l'e-mail attendu,
  la remise à zéro échoue (500) tant que ce compte existe, au lieu de le
  reprendre.
