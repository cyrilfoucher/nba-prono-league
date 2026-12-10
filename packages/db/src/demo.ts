import {
  betSchema,
  generateInviteCode,
  getDemoPick,
  getParisDayRange,
  leagueSchema,
  SEASON_START,
  shiftDay,
} from "@repo/core";

import { randomBytes } from "./random-bytes";

import type { Prisma, PrismaClient } from "./generated/prisma/client";

type TransactionClient = Prisma.TransactionClient;

const MAX_INVITE_CODE_ATTEMPTS = 5;

const DEMO_BET_STAKE = "Pizzas";
// Les 7 derniers jours, aujourd'hui compris : le pari est toujours en cours.
const DEMO_BET_DAYS = 7;

// Paris déjà finis, pour que l'historique de la ligue ne soit pas vide. Chacun dure DEMO_BET_DAYS
// jours et finit `periodsAgo` périodes avant aujourd'hui, juste avant le pari suivant. Aucun
// perdant n'est écrit : il se calcule à l'affichage, et un pari avec un seul inscrit est annulé.
interface DemoPastBet {
  stake: string;
  periodsAgo: number;
  joiners: "everyone" | "creatorOnly";
}

const DEMO_PAST_BETS: readonly DemoPastBet[] = [
  { stake: "Kebabs", periodsAgo: 1, joiners: "everyone" },
  { stake: "Tournée", periodsAgo: 2, joiners: "creatorOnly" },
];

// Environ 7 900 pronos en fin de saison (6 comptes × ~1 320 matchs, play-in et playoffs
// compris), soit 24 000 à 32 000 valeurs selon que Prisma envoie ou non createdAt : sous la
// limite de 65 535 de PostgreSQL. Prisma découpe lui-même l'insertion si besoin. Avec une
// vingtaine de petites requêtes, 1 à 3 s en temps normal. Le délai par défaut de Prisma
// (5 s) est trop juste quand Neon est lent. 30 s laisse une large marge, sous le maxDuration
// de la route. Le réveil de Neon (mise en veille sans activité) se fait pendant maxWait.
const TRANSACTION_TIMEOUT_MS = 30_000;
const TRANSACTION_MAX_WAIT_MS = 10_000;

// Même forme que DemoUser côté web : accuracy est le taux de réussite des pronos générés.
interface DemoUserInput {
  username: string;
  email: string;
  accuracy: number;
}

export interface ResetDemoInput {
  // Compte du visiteur, avec son mot de passe déjà haché comme le fait Better Auth.
  account: DemoUserInput & { passwordHash: string };
  // Joueurs fictifs, sans mot de passe. Le premier crée la ligue de démo.
  players: readonly DemoUserInput[];
  leagueName: string;
  // Jour de Paris (AAAA-MM-JJ) de la réinitialisation : le pari en cours (Pizzas) finit ce jour-là.
  today: string;
}

export interface ResetDemoResult {
  players: number;
  games: number;
  predictions: number;
}

// Un compte porte un pseudo de démo sans avoir l'e-mail de démo attendu : ce n'est pas un
// compte de démo. Le message ne cite ni pseudo ni e-mail, il peut finir dans les logs.
export class DemoAccountConflictError extends Error {
  constructor() {
    super("Un compte existant porte un pseudo de démo sans avoir l'e-mail de démo attendu.");
    this.name = "DemoAccountConflictError";
  }
}

// Même format d'id que Better Auth (generateId : 32 caractères alphanumériques).
type IdGenerator = () => string;

// Crée le compte s'il n'existe pas, sinon remet son nom et son pseudo. Renvoie son id.
// Un compte trouvé par pseudo sans l'e-mail attendu fait échouer toute la transaction :
// aucun vrai compte n'est repris, aucun mot de passe n'est écrasé.
async function upsertDemoUser(
  tx: TransactionClient,
  user: DemoUserInput,
  generateId: IdGenerator,
): Promise<string> {
  const username = user.username.toLowerCase();
  const email = user.email.toLowerCase();
  const names = { name: user.username, username, displayUsername: user.username };
  const existing = await tx.user.findUnique({
    where: { username },
    select: { id: true, email: true },
  });
  if (!existing) {
    const { id } = await tx.user.create({
      data: { id: generateId(), email, emailVerified: false, ...names },
      select: { id: true },
    });
    return id;
  }
  if (existing.email.toLowerCase() !== email) {
    throw new DemoAccountConflictError();
  }
  await tx.user.update({ where: { id: existing.id }, data: names });
  return existing.id;
}

// Même ligne que celle créée par Better Auth à l'inscription (sign-up/email) :
// providerId « credential », accountId égal à l'id du compte, mot de passe haché.
async function setDemoPassword(
  tx: TransactionClient,
  userId: string,
  passwordHash: string,
  generateId: IdGenerator,
): Promise<void> {
  const credential = await tx.account.findFirst({
    where: { userId, providerId: "credential" },
    select: { id: true },
  });
  if (credential) {
    await tx.account.update({ where: { id: credential.id }, data: { password: passwordHash } });
    return;
  }
  await tx.account.create({
    data: {
      id: generateId(),
      accountId: userId,
      providerId: "credential",
      userId,
      password: passwordHash,
    },
  });
}

// Pas de nouvel essai sur erreur d'unicité, comme dans createLeague : dans une transaction,
// une erreur annule tout. Le code est donc vérifié libre avant d'être utilisé.
async function findFreeInviteCode(tx: TransactionClient): Promise<string> {
  for (let attempt = 1; attempt <= MAX_INVITE_CODE_ATTEMPTS; attempt++) {
    const inviteCode = generateInviteCode(randomBytes);
    const existing = await tx.league.findUnique({ where: { inviteCode }, select: { id: true } });
    if (!existing) {
      return inviteCode;
    }
  }
  throw new Error(
    `Aucun code d'invitation libre après ${String(MAX_INVITE_CODE_ATTEMPTS)} tentatives.`,
  );
}

// Efface les pronos, les adhésions et les ligues créées par ces comptes, et rien d'autre.
// Les paris de ces ligues et leurs inscriptions partent avec elles, par cascade.
// Les ids sont relus en base à partir des pseudos exacts : aucun motif.
async function clearDemoData(tx: TransactionClient, usernames: string[]): Promise<void> {
  const users = await tx.user.findMany({
    where: { username: { in: usernames.map((username) => username.toLowerCase()) } },
    select: { id: true },
  });
  const ids = users.map((user) => user.id);
  await tx.prediction.deleteMany({ where: { userId: { in: ids } } });
  await tx.leagueMember.deleteMany({ where: { userId: { in: ids } } });
  // Supprime aussi, par cascade, les adhésions des autres membres de ces ligues.
  await tx.league.deleteMany({ where: { creatorId: { in: ids } } });
}

// Recrée la démo de zéro, dans une seule transaction : en cas d'erreur, rien n'est modifié.
export async function resetDemo(
  db: PrismaClient,
  input: ResetDemoInput,
  generateId: IdGenerator,
): Promise<ResetDemoResult> {
  const { name: leagueName } = leagueSchema.parse({ name: input.leagueName });
  const demoBet = betSchema.parse({
    stake: DEMO_BET_STAKE,
    startDay: shiftDay(input.today, -(DEMO_BET_DAYS - 1)),
    endDay: input.today,
  });
  const pastBets = DEMO_PAST_BETS.map(({ stake, periodsAgo, joiners }) => {
    const endDay = shiftDay(input.today, -DEMO_BET_DAYS * periodsAgo);
    const bet = betSchema.parse({
      stake,
      startDay: shiftDay(endDay, -(DEMO_BET_DAYS - 1)),
      endDay,
    });
    // Dans une transaction, now() est le même pour toutes les lignes : sans date explicite,
    // l'ordre des paris dans l'historique serait aléatoire.
    const createdAt = getParisDayRange(shiftDay(bet.startDay, -1)).start;
    return { bet, createdAt, joiners };
  });

  return db.$transaction(
    async (tx): Promise<ResetDemoResult> => {
      const accountId = await upsertDemoUser(tx, input.account, generateId);
      await setDemoPassword(tx, accountId, input.account.passwordHash, generateId);
      const players: { id: string; player: DemoUserInput }[] = [];
      for (const player of input.players) {
        players.push({ id: await upsertDemoUser(tx, player, generateId), player });
      }

      await clearDemoData(tx, [
        input.account.username,
        ...input.players.map((player) => player.username),
      ]);

      // Arrivée au début de la saison : le classement ne compte que les matchs commencés
      // après l'arrivée du joueur.
      const seasonStart = getParisDayRange(SEASON_START).start;
      // Le créateur est un joueur fictif, pour que le visiteur n'ait pas les droits de gestion.
      const creatorId = players[0]?.id;
      if (creatorId === undefined) {
        throw new Error("La démo a besoin d'au moins un joueur fictif.");
      }
      const memberIds = [accountId, ...players.map(({ id }) => id)];
      const league = await tx.league.create({
        data: {
          name: leagueName,
          inviteCode: await findFreeInviteCode(tx),
          creatorId,
          members: {
            create: memberIds.map((userId) => ({
              userId,
              joinedAt: seasonStart,
            })),
          },
        },
        select: { id: true },
      });

      await tx.bet.create({
        data: {
          leagueId: league.id,
          ...demoBet,
          participants: { create: memberIds.map((userId) => ({ userId })) },
        },
        select: { id: true },
      });

      for (const { bet, createdAt, joiners } of pastBets) {
        const joinerIds = joiners === "everyone" ? memberIds : [creatorId];
        await tx.bet.create({
          data: {
            leagueId: league.id,
            ...bet,
            createdAt,
            participants: {
              create: joinerIds.map((userId) => ({ userId, joinedAt: createdAt })),
            },
          },
          select: { id: true },
        });
      }

      // Matchs terminés seulement : leur résultat ne bouge plus, donc un prono déjà visible
      // reste le même d'une réinitialisation à l'autre.
      const games = await tx.game.findMany({
        where: { startsAt: { gte: seasonStart }, status: "final" },
        select: { id: true, status: true, homeScore: true, visitorScore: true },
      });
      // Le compte de démo aussi, pour que son bilan, son historique et le classement ne soient
      // pas vides. Le visiteur pronostique les matchs à venir.
      const pickers = [{ id: accountId, player: input.account }, ...players];
      const { count } = await tx.prediction.createMany({
        data: pickers.flatMap(({ id, player }) =>
          games.map((game) => ({
            userId: id,
            gameId: game.id,
            pick: getDemoPick(player.username, player.accuracy, game),
          })),
        ),
      });

      return { players: players.length, games: games.length, predictions: count };
    },
    { timeout: TRANSACTION_TIMEOUT_MS, maxWait: TRANSACTION_MAX_WAIT_MS },
  );
}
