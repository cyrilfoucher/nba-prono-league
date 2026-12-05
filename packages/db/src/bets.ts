import {
  betSchema,
  getBetStatus,
  getLeagueRanking,
  getParisDayRange,
  isBetStartAllowed,
  type BetInput,
  type RankingEntry,
  type RankingGame,
  type RankingPrediction,
} from "@repo/core";

import type { PrismaClient } from "./generated/prisma/client";
import { isUniqueViolation } from "./prisma-errors";

export type CreateBetResult =
  | { ok: true; betId: string }
  | {
      ok: false;
      error: "start-not-allowed" | "league-not-found" | "not-creator" | "bet-already-open";
    };

export type BetAccessError = "bet-not-found" | "not-member" | "bet-not-open";

export type JoinBetResult =
  { ok: true; leagueId: string } | { ok: false; error: BetAccessError | "already-participant" };

export type LeaveBetResult =
  { ok: true; leagueId: string } | { ok: false; error: BetAccessError | "not-participant" };

export interface BetParticipantView {
  id: string;
  username: string;
  joinedAt: Date;
}

export interface BetView {
  id: string;
  stake: string;
  startDay: string;
  endDay: string;
  createdAt: Date;
  participants: BetParticipantView[];
}

// `today` : jour de Paris au format AAAA-MM-JJ, calculé par l'appelant.
export async function createBet(
  db: PrismaClient,
  leagueId: string,
  userId: string,
  input: BetInput,
  today: string,
): Promise<CreateBetResult> {
  const { stake, startDay, endDay } = betSchema.parse(input);
  if (!isBetStartAllowed(startDay, today)) {
    return { ok: false, error: "start-not-allowed" };
  }

  return db.$transaction(async (tx): Promise<CreateBetResult> => {
    // Verrou sur la ligue : deux lancements simultanés passent l'un après l'autre, le second
    // voit donc le pari créé par le premier.
    const rows = await tx.$queryRaw<{ creatorId: string | null }[]>`
      SELECT "creatorId" FROM "league" WHERE "id" = ${leagueId} FOR UPDATE
    `;
    const league = rows[0];
    if (!league) {
      return { ok: false, error: "league-not-found" };
    }
    // Un non-membre reçoit la même réponse que pour une ligue inexistante : il n'apprend rien.
    const membership = await tx.leagueMember.findUnique({
      where: { leagueId_userId: { leagueId, userId } },
      select: { userId: true },
    });
    if (!membership) {
      return { ok: false, error: "league-not-found" };
    }
    // Une ligue sans créateur (compte supprimé) refuse donc tout lancement.
    if (league.creatorId !== userId) {
      return { ok: false, error: "not-creator" };
    }

    // Un pari dont la fin est passée est terminé ou annulé : inutile de le lire.
    const bets = await tx.bet.findMany({
      where: { leagueId, endDay: { gte: today } },
      select: { startDay: true, endDay: true, _count: { select: { participants: true } } },
    });
    const hasOpenBet = bets.some((bet) => {
      const status = getBetStatus(bet.startDay, bet.endDay, bet._count.participants, today);
      return status === "a-venir" || status === "en-cours";
    });
    if (hasOpenBet) {
      return { ok: false, error: "bet-already-open" };
    }

    const bet = await tx.bet.create({
      data: { leagueId, stake, startDay, endDay },
      select: { id: true },
    });
    return { ok: true, betId: bet.id };
  });
}

// On ne s'inscrit et ne se retire que d'un pari pas encore commencé, dans une de ses ligues.
async function findOpenBet(
  db: PrismaClient,
  betId: string,
  userId: string,
  today: string,
): Promise<{ ok: true; leagueId: string } | { ok: false; error: BetAccessError }> {
  const bet = await db.bet.findUnique({
    where: { id: betId },
    select: {
      leagueId: true,
      startDay: true,
      endDay: true,
      _count: { select: { participants: true } },
    },
  });
  if (!bet) {
    return { ok: false, error: "bet-not-found" };
  }
  const membership = await db.leagueMember.findUnique({
    where: { leagueId_userId: { leagueId: bet.leagueId, userId } },
    select: { userId: true },
  });
  if (!membership) {
    return { ok: false, error: "not-member" };
  }
  if (getBetStatus(bet.startDay, bet.endDay, bet._count.participants, today) !== "a-venir") {
    return { ok: false, error: "bet-not-open" };
  }
  return { ok: true, leagueId: bet.leagueId };
}

export async function joinBet(
  db: PrismaClient,
  betId: string,
  userId: string,
  today: string,
): Promise<JoinBetResult> {
  const access = await findOpenBet(db, betId, userId, today);
  if (!access.ok) {
    return access;
  }
  const existing = await db.betParticipant.findUnique({
    where: { betId_userId: { betId, userId } },
    select: { userId: true },
  });
  if (existing) {
    return { ok: false, error: "already-participant" };
  }
  try {
    await db.betParticipant.create({ data: { betId, userId } });
  } catch (error) {
    // Deux inscriptions simultanées du même joueur : la seconde bute sur la clé primaire.
    if (isUniqueViolation(error)) {
      return { ok: false, error: "already-participant" };
    }
    throw error;
  }
  return { ok: true, leagueId: access.leagueId };
}

export async function leaveBet(
  db: PrismaClient,
  betId: string,
  userId: string,
  today: string,
): Promise<LeaveBetResult> {
  const access = await findOpenBet(db, betId, userId, today);
  if (!access.ok) {
    return access;
  }
  const { count } = await db.betParticipant.deleteMany({ where: { betId, userId } });
  if (count === 0) {
    return { ok: false, error: "not-participant" };
  }
  return { ok: true, leagueId: access.leagueId };
}

// Renvoie null si le joueur n'est pas membre de la ligue : un non-membre ne voit rien.
export async function getBetsOfLeague(
  db: PrismaClient,
  leagueId: string,
  userId: string,
): Promise<BetView[] | null> {
  const membership = await db.leagueMember.findUnique({
    where: { leagueId_userId: { leagueId, userId } },
    select: { userId: true },
  });
  if (!membership) {
    return null;
  }
  const bets = await db.bet.findMany({
    where: { leagueId },
    include: {
      participants: {
        include: {
          user: { select: { id: true, name: true, username: true, displayUsername: true } },
        },
        orderBy: { joinedAt: "asc" },
      },
    },
    orderBy: { createdAt: "desc" },
  });
  return bets.map((bet) => ({
    id: bet.id,
    stake: bet.stake,
    startDay: bet.startDay,
    endDay: bet.endDay,
    createdAt: bet.createdAt,
    participants: bet.participants.map((participant) => ({
      id: participant.user.id,
      username:
        participant.user.displayUsername ?? participant.user.username ?? participant.user.name,
      joinedAt: participant.joinedAt,
    })),
  }));
}

// Classement des participants sur les matchs terminés de la période du pari.
// Renvoie null si le pari n'existe pas ou si le joueur n'est pas membre de sa ligue.
export async function getBetRanking(
  db: PrismaClient,
  betId: string,
  userId: string,
): Promise<RankingEntry[] | null> {
  const bet = await db.bet.findFirst({
    where: { id: betId, league: { members: { some: { userId } } } },
    select: { startDay: true, endDay: true, participants: { select: { userId: true } } },
  });
  if (!bet) {
    return null;
  }
  const participantIds = bet.participants.map((participant) => participant.userId);
  if (participantIds.length === 0) {
    return [];
  }

  const { start } = getParisDayRange(bet.startDay);
  const { end } = getParisDayRange(bet.endDay);
  const rows = await db.prediction.findMany({
    where: {
      userId: { in: participantIds },
      game: { status: "final", startsAt: { gte: start, lt: end } },
    },
    select: {
      userId: true,
      gameId: true,
      pick: true,
      game: {
        select: { id: true, status: true, startsAt: true, homeScore: true, visitorScore: true },
      },
    },
  });

  const games = new Map<number, RankingGame>();
  const predictions: RankingPrediction[] = [];
  for (const { game, ...prediction } of rows) {
    games.set(game.id, game);
    predictions.push(prediction);
  }
  // Tous les participants partent du premier jour, quelle que soit leur date d'inscription.
  const members = participantIds.map((participantId) => ({
    userId: participantId,
    joinedAt: start,
  }));
  return getLeagueRanking(members, predictions, [...games.values()]);
}
