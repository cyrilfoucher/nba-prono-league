# 0014 — Connexion de l'appli mobile par jeton

- Date : 2026-12-11
- Statut : Acceptée

## Contexte

L'appli Expo (ADR 0013) doit connecter un joueur et enregistrer ses pronostics. Le
site se connecte par cookie, posé par les Server Actions (ADR 0006). Pour le mobile,
le choix est de faire autrement : un **jeton** envoyé dans l'en-tête
`Authorization: Bearer <jeton>`, rangé dans le stockage sécurisé du téléphone.

Contraintes :

- le code serveur doit reconnaître le joueur **par jeton comme par cookie**, sans
  deux façons de lire la session ;
- la connexion mobile a **la même limite** que le site (ADR 0007) ;
- le **compte de démo** marche aussi sur mobile, avec les mêmes restrictions
  (ADR 0009), sans que `DEMO_PASSWORD` quitte le serveur ;
- le développement se fait dans **Expo Go sur un vrai téléphone**, qui ne peut pas
  joindre `localhost` ;
- pas d'inscription mobile dans ce ticket : elle se fait sur le site.

Options étudiées :

1. Le plugin `bearer` de Better Auth, déjà inclus dans `better-auth` 1.7.29.
2. Le plugin `@better-auth/expo` côté serveur et côté mobile.
3. Le plugin `jwt` de Better Auth.
4. L'appel direct de `/api/auth/sign-in/*` par le mobile.

## Décision

### Jeton

- Le plugin **`bearer`** est ajouté dans `apps/web/app/accounts/auth.ts`, avec
  **`requireSignature: true`**, juste avant `nextCookies()`, qui reste le dernier
  plugin.
- Seul un jeton **signé** avec `BETTER_AUTH_SECRET` (HMAC-SHA256) est accepté. Le
  jeton brut de la table `session` est ignoré. Ainsi, un jeton lu dans la base, par
  exemple dans une sauvegarde, ne suffit pas à se connecter.
- Fonctionnement (`plugins/bearer/index.mjs`, lignes 23 à 47) : quand l'en-tête est
  `Bearer <jeton>` et que la signature est bonne, le plugin le transforme en cookie de
  session dans les en-têtes de la requête (`setRequestCookie`, dans
  `cookies/cookie-utils.mjs`, lignes 175 à 179). Les autres cookies sont gardés.
- Si un cookie de session est aussi présent, **le jeton gagne**. Un jeton invalide
  laisse le cookie tel quel.
- `auth.api.getSession` passe par les hooks des plugins (`api/dispatch.mjs`, lignes
  230 à 241). **`getCurrentUser`** (`apps/web/app/accounts/session.ts`) reconnaît donc
  le cookie comme le jeton sans changement. Il reste le seul endroit de l'appli qui lit
  la session : `/api/games`, `/api/predictions` et `/api/assistant` acceptent les deux.

### Routes

- **`POST /api/mobile/sign-in`**, avec un corps `{ identifier, password }`. La règle
  est la même que pour l'action `signIn` : un `@` désigne un e-mail, sinon c'est un
  pseudo.
- **`POST /api/mobile/demo`** : lit `DEMO_PASSWORD` sur le serveur, comme
  `signInDemo`, avec les mêmes messages et les mêmes logs.
- Le code commun avec les Server Actions vit dans `apps/web/app/accounts/sign-in.ts`.
- Une connexion réussie répond `{ token, deviceId }` avec `Cache-Control: no-store`.
- Le jeton signé vient de l'en-tête `set-auth-token`, que le hook `after` de `bearer`
  pose (`plugins/bearer/index.mjs`, lignes 54 à 67). Il est lu avec
  `returnHeaders: true`. Le `token` du corps de Better Auth est le jeton brut, donc
  refusé.
- `nextCookies` pose aussi le cookie de session sur la réponse de la route
  (`integrations/next-js.mjs`, lignes 72 à 99). Ce cookie est retiré : le jeton n'existe
  que dans le corps JSON, puis dans le stockage sécurisé.
- **Déconnexion** : `POST /api/auth/sign-out` avec le jeton. Il n'y a pas de route en
  plus : `api/routes/sign-out.mjs`, ligne 42, lit le cookie produit par `bearer`.
- **`GET /api/games?jour=AAAA-MM-JJ`** (écrite par Cyril) : `getCurrentUser()` (401
  sans session), jour validé par `isAvailableDay` de `@repo/core` (400 sinon, jour
  courant de Paris s'il est absent), matchs du jour avec leurs équipes, l'avis de l'IA,
  le prono du joueur (`pick`) et un champ `isOpen` calculé par `isPredictionOpen` de
  `@repo/core` : c'est l'horloge du serveur qui dit si un prono est encore possible.
  Réponse en `Cache-Control: no-store` ; erreur de base journalisée, 500.
- **`POST /api/predictions`** :
  1. `getCurrentUser()` ;
  2. lecture du corps JSON, limité à 1 Ko ;
  3. validation par `predictionInputSchema` de `@repo/core` ;
  4. enregistrement par `savePrediction` de `@repo/db`.

  Le compte de démo est autorisé.

- Codes d'erreur, les mêmes que pour la route de l'assistant :

  | Code | Cas                                   |
  | ---- | ------------------------------------- |
  | 400  | Corps invalide                        |
  | 401  | Pas de session, ou identifiants faux  |
  | 404  | Match introuvable                     |
  | 409  | Pronostic verrouillé                  |
  | 413  | Corps trop gros                       |
  | 415  | Corps qui n'est pas du JSON           |
  | 429  | Limite de tentatives atteinte         |
  | 500  | Erreur inattendue (base, Better Auth) |
  | 503  | Démo indisponible                     |

### Même limite que le site

- Les seuils de l'ADR 0007 ne changent pas. Les compteurs par IP et par identifiant
  marchent de la même façon. L'exception du compte de démo (ADR 0009) est inchangée.
- Le **compteur par appareil** lit le cookie `device_id`, puis, à défaut, l'en-tête
  **`x-device-id`**, avec le même contrôle de forme UUID.
- Si l'en-tête manque ou est invalide, la route mobile crée un id
  (`crypto.randomUUID()`), l'utilise dès cette tentative et le renvoie **dans toute
  réponse d'une tentative de connexion**, réussie ou non (200, 401, 429, 500, 503).
  Sinon, une appli qui échoue avant sa première connexion réussie changerait d'id à
  chaque essai. Les refus qui précèdent la tentative (400, 413, 415) ne le renvoient
  pas : ils ne passent pas par le limiteur.
- L'id est créé par le serveur, comme le cookie du site. Le mobile n'a donc pas besoin
  de `expo-crypto`.

### Faille trouvée et corrigée sur le hook `before`

- Ajouter seulement le plugin `bearer` ouvrait une faille.
- Dans `api/dispatch.mjs` (lignes 158 à 191), le hook `before` de l'appli passe
  **avant** ceux des plugins, donc avant `bearer`. Chaque hook reçoit les en-têtes
  d'origine, et ceux qui sont modifiés ne sont appliqués qu'après tous les hooks
  (lignes 103 à 121).
- `getSessionFromCtx` (`api/routes/session.mjs`, lignes 249 à 266) appelle l'endpoint
  de session directement, sans les hooks. Dans notre hook, il ne voyait donc pas le
  joueur connecté par jeton.
- Conséquences, vérifiées avant la correction :
  - le **compte de démo connecté par jeton pouvait changer son mot de passe**, et les
    autres refus de l'ADR 0009 dans le hook étaient contournés de la même façon ;
  - le compteur `password-check` par identifiant (ADR 0008) était sauté.
- **Correction** : le hook lit la session avec `readHookSessionUser`, qui appelle
  `auth.api.getSession({ headers })`. Cet appel repasse par tous les hooks, donc par
  `bearer`, comme `getCurrentUser`. Il reconnaît le cookie comme le jeton.
- Les tests couvrent par jeton les six chemins refusés au compte de démo, un appel HTTP
  à `/change-password` et le compteur avec l'id du joueur.
- **Règle** : dans un hook de Better Auth, la session se lit avec
  `auth.api.getSession`, jamais avec `getSessionFromCtx`.

### Contrôle d'origine

- Le mobile est une appli native, pas une page web : une requête native n'a pas
  d'en-tête `Origin`.
- `originCheckMiddleware` (`api/index.mjs`, lignes 161 à 165) ne s'applique qu'aux
  requêtes HTTP. Il est sauté pour les appels `auth.api.*` faits par nos routes
  (`api/middlewares/origin-check.mjs`, ligne 44).
- `validateOrigin` (lignes 96 à 118) ne contrôle rien quand la requête n'a pas de
  cookie. **Rien n'est ajouté à `trustedOrigins`**, même pour l'adresse IP du Mac
  en développement.
- **Contrainte** : une requête qui envoie un cookie sans `Origin` est refusée avec
  **403 `MISSING_OR_NULL_ORIGIN`** (ligne 111), même avec un jeton valide. Le mobile
  envoie donc ses requêtes avec `credentials: "omit"`.
- Les routes qui acceptent aussi le cookie exigent `Content-Type: application/json`.
  Un autre site ne peut pas envoyer ce type sans l'accord du navigateur (préflight
  CORS), ce qui protège du CSRF.
- Un jeton n'est jamais envoyé automatiquement par un navigateur : ce chemin n'expose
  pas au CSRF.
- Better Auth coupe ce contrôle en test (`context/create-context.mjs`, ligne 212).
  `auth-origin.test.ts` le réactive pour le vérifier vraiment.

### Le jeton ne sort jamais vers le navigateur

- Avec `bearer`, toute réponse HTTP de `/api/auth/*` qui pose le cookie de session
  contient aussi l'en-tête `set-auth-token` (`plugins/bearer/index.mjs`, ligne 65), avec
  `Access-Control-Expose-Headers`. C'est le cas d'une connexion, ou de
  `GET /api/auth/get-session` quand la session est prolongée.
- Sur le site, ce jeton serait lisible par du JavaScript. En cas de faille XSS, un
  script pourrait le voler et le réutiliser depuis ailleurs, alors que le cookie
  `HttpOnly` l'en empêche.
- **Décision** : `set-auth-token` est retiré des réponses de `/api/auth/[...all]`
  (`apps/web/app/accounts/hide-auth-token.ts`), ainsi que sa mention dans
  `Access-Control-Expose-Headers` ; les autres en-têtes exposés sont gardés. Les
  routes mobiles lisent le jeton côté serveur, dans les en-têtes renvoyés par
  `auth.api.*` : elles n'ont pas besoin de cet en-tête dans la réponse HTTP. Le site garde
  ainsi la protection du cookie `HttpOnly`.

### Côté mobile

- Le jeton et l'id d'appareil sont rangés avec **`expo-secure-store`** : Keychain sur
  iOS, Keystore sur Android, chiffrés.
- Les requêtes se font avec un simple `fetch`, qui ajoute `Authorization` et
  `x-device-id`, avec `credentials: "omit"`.
- L'adresse du serveur vient de **`EXPO_PUBLIC_API_URL`**. Elle est publique : ce n'est
  pas un secret.
- **Session expirée ou révoquée** : une réponse 401 à une requête qui portait le jeton
  efface le jeton rangé et prévient l'état de session de l'appli, qui revient à l'écran
  de connexion. Un 401 sans jeton envoyé (identifiants faux à la connexion) ne
  déconnecte pas. Au démarrage, la présence d'un jeton suffit à ouvrir les onglets : un jeton
  expiré est détecté au premier appel.
- Tout ce qui touche au compte sur le mobile (stockage, client, état de session, écran)
  est rangé dans **`apps/mobile/accounts/`**, comme `apps/web/app/accounts/` sur le site.
- Un problème de configuration (`EXPO_PUBLIC_API_URL` absente) affiche au joueur un
  message neutre ; le détail pour le développeur va dans `console.error`.

### Une seule règle de validation des pronos

- `predictionInputSchema` de `@repo/core` valide les pronos de `/api/predictions` **et**
  de la Server Action `savePredictionAction` du site, qui n'a plus ses propres
  fonctions `parseGameId` et `parsePick`. La règle n'existe qu'une fois.

### Développement avec Expo Go

- Le téléphone ne peut pas joindre `localhost`, qui désigne le téléphone lui-même. En
  local, `EXPO_PUBLIC_API_URL` vaut l'adresse IP du Mac sur le Wi-Fi, par exemple
  `http://192.168.1.20:3000`. On l'obtient avec `ipconfig getifaddr en0`.
- Elle va dans **`apps/mobile/.env`**, créé par Cyril : Expo lit le `.env` du dossier de
  l'appli. Le modèle commenté est dans `.env.example`.
- Le téléphone et le Mac doivent être sur le même Wi-Fi.
- `pnpm dev` doit répondre depuis le réseau local. Le pare-feu de macOS peut demander
  d'autoriser `node`.

Alternatives écartées :

- **`@better-auth/expo`** : il range des cookies et les renvoie dans l'en-tête
  `Cookie`, pas un jeton `Authorization`. Il ajoute aussi deux dépendances au mobile
  (`@better-auth/expo` et `better-auth`).
- **Plugin `jwt`** : un JWT ne peut pas être révoqué avant son expiration. La table
  `session` permet déjà la déconnexion.
- **Appel direct de `/api/auth/sign-in/*` par le mobile** : pas d'id d'appareil pour le
  limiteur, et une connexion à la démo impossible sans envoyer `DEMO_PASSWORD` au
  téléphone.
- **`bearer` sans `requireSignature`** : un jeton brut lu en base suffirait.
- **AsyncStorage** : pas chiffré.
- **Id d'appareil créé par le téléphone** : il faudrait `expo-crypto` en plus, pour la
  même protection.

## Conséquences

- Une dépendance mobile : `expo-secure-store`. Aucune côté serveur.
- Une nouvelle variable publique, `EXPO_PUBLIC_API_URL`, dans `apps/mobile/.env` et
  décrite dans `.env.example`.
- Aucune migration.
- La durée de session est la même que sur le site (défaut de Better Auth).
- Après un jour, `getSession` prolonge la session et `nextCookies` peut renvoyer un
  `Set-Cookie`. Si le téléphone gardait ce cookie et le renvoyait, `sign-out`
  répondrait 403 `MISSING_OR_NULL_ORIGIN`. C'est à vérifier dans Expo Go. Une route
  `/api/mobile/sign-out`, qui appellerait `auth.api.signOut`, ne sera ajoutée que si le
  problème apparaît.
- Les futures routes mobiles qui touchent aux ligues reprendront `isDemo` de
  `getCurrentUser` pour appliquer les restrictions de l'ADR 0009.
- Le hook `before` fait un appel à `auth.api.getSession` au lieu de
  `getSessionFromCtx`. Cet appel crée son propre contexte et ne remplit pas le cache de
  session du contexte de la requête (`ctx.context.session`), que `sessionMiddleware`
  réutilise. Pour les routes qui ont aussi ce middleware (`/list-sessions`,
  `/revoke-*`), la session peut donc être lue deux fois en base. C'est accepté : ces
  routes sont rares, et la lecture par les hooks est ce qui ferme la faille.
- Cet ADR complète les ADR 0006, 0007, 0008 et 0009 sans les contredire. Les routes à
  secret (`/api/collect`, `/api/demo/reset`, `/api/advice`) et `/api/mcp` n'appellent
  pas Better Auth : `bearer` ne les touche pas.
