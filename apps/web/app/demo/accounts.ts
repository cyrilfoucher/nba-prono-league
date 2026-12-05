// Seule source des comptes de démo (voir docs/decisions/0009-compte-de-demo.md).
// Ils sont repérés par égalité exacte avec ces pseudos, jamais par un motif : un motif
// pourrait désigner le compte d'un vrai joueur au pseudo ressemblant.
// Domaine en .invalid : réservé, il ne peut recevoir aucun courrier.

export interface DemoUser {
  username: string;
  email: string;
  // Part des matchs terminés où les pronos générés désignent le bon vainqueur, en %.
  accuracy: number;
}

// Le compte sur lequel se connecte le visiteur. Il reçoit aussi des pronos générés sur les
// matchs terminés ; les matchs à venir restent à pronostiquer par le visiteur.
export const DEMO_ACCOUNT: DemoUser = {
  username: "Demo",
  email: "demo@demo.invalid",
  accuracy: 58,
};

// Joueurs fictifs : aucun mot de passe, personne ne peut se connecter avec eux.
// Le premier est le créateur de la ligue de démo.
export const DEMO_PLAYERS: readonly DemoUser[] = [
  { username: "Moussa_23", email: "moussa_23@demo.invalid", accuracy: 70 },
  { username: "Clara_Hoops", email: "clara_hoops@demo.invalid", accuracy: 65 },
  { username: "Julien_B", email: "julien_b@demo.invalid", accuracy: 60 },
  { username: "Sarah_NBA", email: "sarah_nba@demo.invalid", accuracy: 55 },
  { username: "Tom_Fadeaway", email: "tom_fadeaway@demo.invalid", accuracy: 48 },
];

export const DEMO_LEAGUE_NAME = "Ligue de démo";

// Better Auth range le pseudo en minuscules dans `username`.
const DEMO_ACCOUNT_USERNAME = DEMO_ACCOUNT.username.toLowerCase();

const ALL_DEMO_USERNAMES = new Set(
  [DEMO_ACCOUNT, ...DEMO_PLAYERS].map((user) => user.username.toLowerCase()),
);

// `username` : le champ de la session (en minuscules), jamais le nom affiché.
export function isDemoAccount(username: string | null | undefined): boolean {
  return username === DEMO_ACCOUNT_USERNAME;
}

// Pseudos réservés à la démo : personne d'autre ne peut s'inscrire avec.
export function isDemoUsername(username: string): boolean {
  return ALL_DEMO_USERNAMES.has(username.toLowerCase());
}

// Ligue de démo : son créateur (colonne `username`, null si le compte est supprimé) est un
// compte de démo. Sert à la fois au refus d'adhésion et au masquage du code d'invitation.
export function isDemoLeagueCreator(creatorUsername: string | null): boolean {
  return creatorUsername !== null && isDemoUsername(creatorUsername);
}

const ALL_DEMO_EMAILS = new Set(
  [DEMO_ACCOUNT, ...DEMO_PLAYERS].map((user) => user.email.toLowerCase()),
);

// E-mails réservés à la démo : personne d'autre ne peut s'inscrire avec.
export function isDemoEmail(email: string): boolean {
  return ALL_DEMO_EMAILS.has(email.toLowerCase());
}

// Le compte de démo est partagé par tous les visiteurs : un compteur par identifiant le
// bloquerait pour tout le monde. Voir docs/decisions/0009-compte-de-demo.md.
// `identifier` : la saisie « Pseudo ou e-mail », déjà sans espaces autour et en minuscules.
export function isDemoSignInIdentifier(identifier: string): boolean {
  return identifier === DEMO_ACCOUNT_USERNAME || identifier === DEMO_ACCOUNT.email.toLowerCase();
}

// Messages des refus, réutilisables pour expliquer les boutons désactivés.
export const DEMO_RESTRICTION_MESSAGES = {
  changePassword: "Le compte de démo ne permet pas de changer le mot de passe.",
  deleteAccount: "Le compte de démo ne peut pas être supprimé.",
  createLeague: "Le compte de démo ne permet pas de créer une ligue.",
  joinLeague: "Le compte de démo ne permet pas de rejoindre une autre ligue.",
  createBet: "Le compte de démo ne permet pas de lancer un pari.",
  manageSessions: "Le compte de démo ne permet pas de gérer les sessions.",
} as const;
