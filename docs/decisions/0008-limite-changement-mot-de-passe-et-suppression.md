# 0008 — Limite du changement de mot de passe et de la suppression de compte

- Date : 2026-12-02
- Statut : Acceptée

## Contexte

La page « Mon profil » permet de changer son mot de passe et de supprimer son
compte. Better Auth 1.7.29 fournit les deux routes : `/change-password` et
`/delete-user` (activée par `user.deleteUser.enabled`).

Ces deux routes vérifient le mot de passe actuel. Elles permettent donc de
deviner un mot de passe, comme la connexion, à quelqu'un qui a accès à une
session ouverte (ordinateur partagé, cookie volé). L'ADR 0007 ne couvre que la
connexion et l'inscription, et le limiteur intégré de Better Auth ne protège pas
les server actions (`auth.api.*`), pour les raisons détaillées dans l'ADR 0007.

Deux autres points :

- `/change-password` n'applique que `minPasswordLength` et `maxPasswordLength`.
  Une règle ajoutée plus tard à `signUpSchema` ne s'appliquerait pas au nouveau
  mot de passe.
- `/delete-user` accepte trois façons de confirmer : le mot de passe, un token
  envoyé par email, ou rien du tout si la session a moins de `freshAge`
  (24 h par défaut). Dans ce dernier cas, une session ouverte suffit pour
  supprimer le compte, sans aucune vérification.

## Décision

- Les chemins `/change-password` et `/delete-user` passent par le limiteur maison
  de l'ADR 0007 (hook `before`, table `auth_attempt`), avec une action commune
  `password-check`. Commune : les deux routes vérifient le même mot de passe,
  alterner entre elles ne doit pas doubler le nombre d'essais.
- Seuils, les mêmes que pour la connexion :

  | Action         | Compteur    | Seuil       | Raison                                                                                                                      |
  | -------------- | ----------- | ----------- | --------------------------------------------------------------------------------------------------------------------------- |
  | password-check | appareil    | 5 / 5 min   | Une personne qui se trompe de mot de passe actuel réessaie 2 ou 3 fois. Au-delà, c'est un script.                           |
  | password-check | IP          | 20 / 15 min | Large, car une IP est souvent partagée. Filet contre un script qui supprime son cookie.                                     |
  | password-check | identifiant | 10 / 15 min | Protège un compte précis, même si l'attaquant change d'appareil et d'IP avec la même session (cookie volé rejoué ailleurs). |

- Le compteur identifiant est **clé par l'id du compte connecté** :
  `rl:identifier:<id>:password-check`. L'id est lu dans le hook avec
  `getSessionFromCtx` de `better-auth/api`, pas dans le body : ces routes n'ont
  ni email ni pseudo, et une valeur du body serait choisie par le client.
  L'id n'est pas haché : il vient de la base, pas du client ; il est opaque, de
  longueur bornée, et ne contient aucune donnée personnelle.
- Sans session valide, le compteur identifiant est sauté. La route refuse de
  toute façon la requête (`UNAUTHORIZED`), et les compteurs appareil et IP
  restent comptés.
- Dans le hook, pour `/change-password`, `newPassword` est validé avec
  `signUpSchema.shape.password` de `@repo/core`, la même règle qu'à
  l'inscription. Le premier message d'erreur est renvoyé avec `BAD_REQUEST`.
  Le schéma complet du formulaire (avec la confirmation) n'est pas utilisé : la
  requête envoyée à Better Auth n'a pas de champ de confirmation.
- Dans le hook, pour `/delete-user`, un champ `password` texte non vide est
  **obligatoire**, sinon `BAD_REQUEST`. Aucune suppression sur simple session
  récente ni sur token : Better Auth vérifie alors toujours le mot de passe
  avant de supprimer. L'envoi d'un email de confirmation
  (`sendDeleteAccountVerification`) n'est pas configuré.
- L'ordre du hook reste celui de l'ADR 0007 : la limite est appliquée avant la
  validation, pour qu'une requête invalide compte aussi comme un essai.
- Les deux chemins sont ajoutés à la liste qui désactive le limiteur intégré
  (`customRules`), pour ne pas compter une requête deux fois.

Alternatives écartées :

- **Le limiteur intégré de Better Auth** : il ne voit pas les server actions
  (ADR 0007).
- **Réutiliser l'action `sign-in`** : une personne qui vient de se connecter
  après quelques erreurs aurait moins d'essais pour changer son mot de passe, et
  la clé identifiant de la connexion (email ou pseudo haché) n'existe pas ici.
- **Une clé identifiant lue dans le body** : ces routes n'ont pas d'email, et la
  valeur serait choisie par l'attaquant.
- **Laisser la suppression par session récente** : un cookie volé suffirait pour
  supprimer un compte, sans connaître son mot de passe.

## Conséquences

- La session est lue une fois de plus par requête sur ces deux routes : une
  fois par le hook, une fois par `sensitiveSessionMiddleware` de Better Auth,
  qui relit la session en base au lieu de reprendre celle du hook.
- Un tiers qui a une session ouverte sur un compte peut bloquer ces deux
  actions pour ce compte, par fenêtres de 15 minutes. C'est accepté : la
  connexion a ses propres compteurs (action `sign-in`) et reste possible.
- La suppression du compte efface aussi ses sessions et ses identifiants
  (Better Auth), ses adhésions et ses pronostics (cascades Prisma). Ses ligues
  restent, sans créateur (`onDelete: SetNull`). Aucune migration.
- Aucune nouvelle table ni variable d'environnement.
