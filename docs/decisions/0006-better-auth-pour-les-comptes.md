# 0006 — Better Auth pour les comptes

- Date : 2026-11-29
- Statut : Acceptée

## Contexte

La V1 a besoin de comptes : inscription avec email, mot de passe et pseudo,
connexion et déconnexion. La V2 ajoutera une application Expo : la solution
choisie doit fonctionner sur le web comme sur mobile.

Contraintes :

- les utilisateurs doivent vivre dans notre base Neon, à côté des ligues et des
  pronostics, pour pouvoir les relier par des clés étrangères ;
- le projet est un portfolio : pas de service payant ;
- Cyril doit garder la main sur les règles de validation, qui sont dans
  `packages/core`.

Options étudiées :

1. Better Auth installé dans l'appli, avec l'adaptateur Prisma.
2. Better Auth géré par Neon (Neon Auth).
3. Clerk, service hébergé.
4. Auth.js (anciennement NextAuth).
5. Une authentification écrite à la main.

## Décision

- **Better Auth** est installé dans l'appli web (`better-auth`, version exacte).
- Les utilisateurs, sessions et comptes sont enregistrés dans **Neon via Prisma**
  (`@repo/db`), dans les tables `user`, `session`, `account` et `verification`.
- Le plugin **`username`** ajoute le pseudo. Il l'enregistre en minuscules
  (unicité insensible à la casse) et garde la forme saisie dans
  `displayUsername`.
- Mot de passe : **12 caractères minimum**, sans règle de composition
  (majuscule, chiffre…), comme le recommande le NIST (SP 800-63B).
- Les règles de validation restent **uniques**, dans `signUpSchema` de
  `packages/core` : la configuration de Better Auth lit les longueurs dans ce
  schéma, et un hook refuse une inscription que le schéma refuse.
- Adresse du site : `BETTER_AUTH_URL` est fixe, alors que chaque déploiement
  Preview de Vercel a sa propre adresse. En Preview (`VERCEL_ENV` vaut
  `preview`), l'adresse est construite à partir de `VERCEL_URL` ; partout
  ailleurs, `BETTER_AUTH_URL` est utilisée. L'adresse de branche
  (`VERCEL_BRANCH_URL`) est ajoutée aux origines de confiance.
- En Production, l'appli refuse de démarrer si `BETTER_AUTH_URL` manque. Sans
  elle, Better Auth déduirait l'adresse du site de l'en-tête `Host`, que le
  client peut choisir, avec pour seul signal un avertissement dans les logs.

Choix de sécurité sur les données du profil. La route `/api/auth/[...all]`
expose tous les endpoints de Better Auth, même ceux dont la V1 n'a pas besoin.
Une requête peut contourner le formulaire et envoyer d'autres champs que ceux
de `signUpSchema`. Trois règles l'empêchent :

- **Les noms affichés sont imposés à l'inscription.** Le hook remplace `name`
  et `displayUsername` par le pseudo validé. Sinon, n'importe qui pourrait
  s'inscrire sous le pseudo `xyz` et s'afficher « Cyril » dans les classements,
  ou envoyer un nom de 10 000 caractères.
- **Le champ `image` est refusé à l'inscription.** Better Auth l'accepte, et la
  fusion du hook garde les champs qu'il ne remplace pas : une adresse d'image
  choisie par n'importe qui serait enregistrée, puis chargée le jour où une page
  affichera l'avatar.
- **Le profil ne peut pas être modifié.** L'endpoint `/update-user` est refusé
  par le hook, et le plugin `username` rend le pseudo non modifiable
  (`immutableUsername`). La V1 n'a pas d'écran de modification du profil ; cette
  route sera rouverte avec la page de profil, avec les mêmes règles qu'à
  l'inscription.

Alternatives écartées :

- **Better Auth géré par Neon** : moins de contrôle sur la configuration, et
  suit les versions de Better Auth avec retard.
- **Clerk** : les utilisateurs sont stockés hors de notre base, et le service
  devient payant au-delà de l'offre gratuite.
- **Auth.js** : la v5 est toujours en bêta, et le projet est passé en
  maintenance sous l'équipe de Better Auth.
- **Authentification maison** : trop risqué (stockage des mots de passe,
  sessions, attaques connues).
- **Liste d'adresses Preview écrite à la main** : impossible à tenir, chaque
  déploiement a sa propre adresse.

## Conséquences

- `BETTER_AUTH_SECRET` doit être défini en local et sur Vercel, en Production et
  en Preview.
- `BETTER_AUTH_URL` doit être défini en local et en Production seulement ; en
  Preview, l'adresse vient de `VERCEL_URL`.
- Ces variables et celles de Vercel (`VERCEL_ENV`, `VERCEL_URL`,
  `VERCEL_BRANCH_URL`) sont déclarées dans `globalEnv` de `turbo.json`.
- Une migration Prisma crée les quatre tables. Elle est générée sans être
  appliquée : c'est Cyril qui l'applique.
- Un déploiement de Production sans `BETTER_AUTH_URL` échoue dès le build, au
  lieu de tourner avec une mauvaise adresse.
- Les tests du hook doivent couvrir ces trois règles.
- Une inscription avec un email déjà utilisé révèle que cette adresse a un
  compte. C'est accepté en V1 : l'appli n'envoie pas d'emails, donc pas de
  confirmation possible. À revoir quand l'envoi d'emails existera.
