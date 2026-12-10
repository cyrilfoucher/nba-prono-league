# 0013 — Expo et Metro pour l'appli mobile

- Date : 2026-12-10
- Statut : Acceptée

## Contexte

La V2 ajoute une appli mobile (ticket #69). Elle doit vivre dans le monorepo, dans
`apps/mobile`, et réutiliser la logique métier de `packages/core` sans la recopier.

Contraintes :

- `packages/core` n'a pas d'étape de compilation : il exporte ses fichiers
  TypeScript (`"exports": { ".": "./src/index.ts" }`) avec des imports sans extension
  (ADR 0003) ;
- `pnpm lint`, `pnpm check-types` et `pnpm test` doivent couvrir l'appli mobile, et
  la CI doit rester verte sans modification ;
- `tsc` tourne avec TypeScript 7 et le lint typé avec TypeScript 6 (ADR 0001) ;
- `pnpm dev` doit continuer à ne lancer que le site.

## Décision

- **Expo SDK 58 avec expo-router.** Expo fournit la compilation, les outils de
  développement et l'accès aux fonctions du téléphone sans configurer Xcode ni
  Android Studio. expo-router organise les écrans en fichiers dans `app/`, comme
  l'App Router de Next.js côté web.
- **`packages/core` consommé en source par Metro.** Metro, le bundler d'Expo,
  résout les imports sans extension et compile le TypeScript de core. La
  configuration se limite à `getDefaultConfig()` de `expo/metro-config`, qui
  détecte le monorepo tout seul. C'est la même logique que l'ADR 0003 : pas de
  `dist/` à produire pour core.
- **Une configuration TypeScript dédiée, `packages/typescript-config/expo.json`**,
  qui étend `base.json` (résolution « Bundler », condition `react-native`, JSX,
  `noEmit`), plutôt que `expo/tsconfig.base`. On garde ainsi les règles strictes
  du projet (`noUncheckedIndexedAccess`, `noImplicitReturns`…) et on maîtrise les
  options utilisées, pour rester compatible avec TypeScript 7.
- **React 19.3 sur mobile, React 19.2.8 sur le web.** Expo SDK 58 demande
  React 19.3. Chaque appli déclare sa propre version : pnpm les installe
  séparément. Une exception : les types de styled-jsx inclus dans `next`
  importent `react` sans le déclarer, et prenaient donc le `@types/react` hissé
  par pnpm, celui du mobile. Un `packageExtensions` dans `pnpm-workspace.yaml`
  déclare `@types/react` comme pair optionnel de `next`, qui utilise alors la
  version du site.
- **Un script `start` plutôt que `dev`.** `pnpm dev` lance le script `dev` de
  toutes les applis via Turborepo, et Expo est interactif (QR code, raccourcis
  clavier). L'appli mobile se lance avec `pnpm --filter mobile start`. Elle n'a
  pas non plus de script `build` : la compilation pour les stores viendra plus tard.

Alternatives écartées :

- **React Native sans Expo** : il faudrait gérer soi-même les projets natifs iOS et
  Android, ce qui demande beaucoup de travail pour un projet de cette taille.
- **Étendre `expo/tsconfig.base`** : elle impose ses propres options, moins strictes
  que celles du projet, et n'est pas pensée pour TypeScript 7.
- **Compiler core dans un `dist/`** : écarté pour les mêmes raisons que dans
  l'ADR 0003.

## Conséquences

- L'appli mobile importe `@repo/core` comme le site, sans configuration
  supplémentaire.
- `pnpm lint`, `pnpm check-types` et `pnpm test` incluent l'appli mobile ;
  `pnpm build` et `pnpm dev` ne la concernent pas.
- Le code de core est désormais vérifié par TypeScript dans deux environnements :
  Node (site) et React Native (mobile). Une API propre à Node ou au navigateur
  utilisée dans core doit aussi exister côté mobile. Ce ticket l'a appliqué deux fois :
  `fetch` reçoit l'URL sous forme de texte (`url.toString()`), car les types de React
  Native n'acceptent pas d'objet `URL`, et `generateInviteCode` reçoit sa source de
  hasard en paramètre, car `crypto` n'existe pas côté mobile (`packages/db` lui passe
  `crypto.getRandomValues`).
- Les dossiers générés par Expo (`.expo/`, `ios/`, `android/`) sont ignorés par Git
  et Prettier.
- Ce changement ne contredit aucun ADR précédent.
