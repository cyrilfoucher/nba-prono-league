import {
  clampHistoryPage,
  generateInviteCode,
  getHistoryPageCount,
  getJoinLeagueError,
  getParisDayRange,
  getPredictionResult,
  isPredictionVisible,
  leagueSchema,
  parseHistoryPage,
  parseHistoryPageSize,
  SEASON_START,
  type Game,
  type GameSide,
  type JoinLeagueError,
  type JoinLeagueInput,
  type LeagueInput,
  type PredictionResult,
  type RankingGame,
  type RankingMember,
  type RankingPrediction,
} from "@repo/core";

import { randomBytes } from "./random-bytes";

import type { Prisma, PrismaClient } from "./generated/prisma/client";
import { getFinalPredictionsOfUsers, SEASON_PREDICTION_SELECT } from "./predictions";
import { isUniqueViolation } from "./prisma-errors";

const MAX_INVITE_CODE_ATTEMPTS = 5;

export interface LeagueSummary {
  id: string;
  name: string;
  inviteCode: string;
  createdAt: Date;
  isCreator: boolean;
  memberCount: number;
}

export interface LeagueMemberView {
  id: string;
  username: string;
  joinedAt: Date;
  isCreator: boolean;
}

export interface LeagueDetail {
  id: string;
  name: string;
  inviteCode: string;
  createdAt: Date;
  // Pseudo exact (colonne username, en minuscules) du créateur, jamais le nom affiché ;
  // null si le créateur a supprimé son compte.
  creatorUsername: string | null;
  // Pseudo du créateur tel qu'il l'a saisi, pour l'affichage ; null s'il a supprimé son compte.
  creatorDisplayName: string | null;
  members: LeagueMemberView[];
}

export type JoinLeagueResult =
  { ok: true; leagueId: string } | { ok: false; error: JoinLeagueError | "league-not-found" };

// Une ligue dont le créateur a supprimé son compte n'a plus de créateur : personne ne l'est.
function isLeagueCreator(creatorId: string | null, userId: string): boolean {
  return creatorId !== null && creatorId === userId;
}

export async function createLeague(
  db: PrismaClient,
  creatorId: string,
  input: LeagueInput,
): Promise<{ id: string; inviteCode: string }> {
  const { name } = leagueSchema.parse(input);

  for (let attempt = 1; attempt <= MAX_INVITE_CODE_ATTEMPTS; attempt++) {
    try {
      return await db.league.create({
        data: {
          name,
          inviteCode: generateInviteCode(randomBytes),
          creatorId,
          members: { create: { userId: creatorId } },
        },
        select: { id: true, inviteCode: true },
      });
    } catch (error) {
      // Seul le code d'invitation peut entrer en collision : on en tire un autre.
      if (!isUniqueViolation(error)) {
        throw error;
      }
    }
  }
  throw new Error(
    `Aucun code d'invitation libre après ${String(MAX_INVITE_CODE_ATTEMPTS)} tentatives.`,
  );
}

export async function joinLeague(
  db: PrismaClient,
  userId: string,
  input: JoinLeagueInput,
): Promise<JoinLeagueResult> {
  try {
    return await db.$transaction(async (tx): Promise<JoinLeagueResult> => {
      // FOR UPDATE verrouille la ligue jusqu'à la fin de la transaction : deux adhésions
      // simultanées passent l'une après l'autre, la seconde voit donc la dernière place prise.
      // OF "league" : seule la ligue est verrouillée, pas le compte du créateur.
      const rows = await tx.$queryRaw<{ id: string }[]>`
        SELECT "league"."id" FROM "league"
        JOIN "user" ON "user"."id" = "league"."creatorId"
        WHERE "league"."inviteCode" = ${input.code} AND "user"."username" = ${input.creatorUsername}
        FOR UPDATE OF "league"
      `;
      const league = rows[0];
      if (!league) {
        return { ok: false, error: "league-not-found" };
      }

      const memberCount = await tx.leagueMember.count({ where: { leagueId: league.id } });
      const membership = await tx.leagueMember.findUnique({
        where: { leagueId_userId: { leagueId: league.id, userId } },
        select: { userId: true },
      });

      const error = getJoinLeagueError(memberCount, membership !== null);
      if (error) {
        return { ok: false, error };
      }

      await tx.leagueMember.create({ data: { leagueId: league.id, userId } });
      return { ok: true, leagueId: league.id };
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      return { ok: false, error: "already-member" };
    }
    throw error;
  }
}

export async function getLeaguesOfUser(db: PrismaClient, userId: string): Promise<LeagueSummary[]> {
  const leagues = await db.league.findMany({
    where: { members: { some: { userId } } },
    include: { _count: { select: { members: true } } },
    orderBy: { createdAt: "asc" },
  });
  return leagues.map((league) => ({
    id: league.id,
    name: league.name,
    inviteCode: league.inviteCode,
    createdAt: league.createdAt,
    isCreator: isLeagueCreator(league.creatorId, userId),
    memberCount: league._count.members,
  }));
}

// Renvoie null si la ligue n'existe pas ou si le joueur n'en fait pas partie :
// un non-membre ne doit rien apprendre de la ligue.
export async function getLeagueForMember(
  db: PrismaClient,
  leagueId: string,
  userId: string,
): Promise<LeagueDetail | null> {
  const league = await db.league.findFirst({
    where: { id: leagueId, members: { some: { userId } } },
    include: {
      creator: { select: { username: true, displayUsername: true } },
      members: {
        include: {
          user: { select: { id: true, name: true, username: true, displayUsername: true } },
        },
        orderBy: { joinedAt: "asc" },
      },
    },
  });
  if (!league) {
    return null;
  }
  return {
    id: league.id,
    name: league.name,
    inviteCode: league.inviteCode,
    createdAt: league.createdAt,
    creatorUsername: league.creator?.username ?? null,
    creatorDisplayName: league.creator
      ? (league.creator.displayUsername ?? league.creator.username)
      : null,
    members: league.members.map((member) => ({
      id: member.user.id,
      username: member.user.displayUsername ?? member.user.username ?? member.user.name,
      joinedAt: member.joinedAt,
      isCreator: isLeagueCreator(league.creatorId, member.user.id),
    })),
  };
}

export interface LeagueInvitation {
  id: string;
  name: string;
  memberCount: number;
  // Pseudo du créateur tel qu'il l'a saisi, pour l'affichage.
  creatorName: string;
}

// Aperçu d'une ligue à partir de son code et du pseudo de son créateur, pour la page
// d'invitation. Une ligue dont le créateur a supprimé son compte n'est plus trouvable.
export async function getLeagueInvitation(
  db: PrismaClient,
  input: JoinLeagueInput,
): Promise<LeagueInvitation | null> {
  const league = await db.league.findFirst({
    where: { inviteCode: input.code, creator: { username: input.creatorUsername } },
    select: {
      id: true,
      name: true,
      creator: { select: { displayUsername: true } },
      _count: { select: { members: true } },
    },
  });
  if (!league) {
    return null;
  }
  return {
    id: league.id,
    name: league.name,
    memberCount: league._count.members,
    creatorName: league.creator?.displayUsername ?? input.creatorUsername,
  };
}

export interface LeagueStandingsLeague {
  id: string;
  name: string;
  members: RankingMember[];
}

export interface LeagueStandingsData {
  leagues: LeagueStandingsLeague[];
  predictions: RankingPrediction[];
  games: RankingGame[];
}

// Ligues du joueur et pronostics terminés de tous leurs membres, lus en une fois pour toutes
// les ligues : le classement de chaque ligue se calcule ensuite sans requête supplémentaire.
export async function getLeagueStandingsOfUser(
  db: PrismaClient,
  userId: string,
): Promise<LeagueStandingsData> {
  const leagues = await db.league.findMany({
    where: { members: { some: { userId } } },
    select: {
      id: true,
      name: true,
      members: { select: { userId: true, joinedAt: true } },
    },
    orderBy: { createdAt: "asc" },
  });
  if (leagues.length === 0) {
    return { leagues: [], predictions: [], games: [] };
  }

  const memberIds = new Set(leagues.flatMap((league) => league.members.map((m) => m.userId)));
  const { predictions, games } = await getFinalPredictionsOfUsers(db, [...memberIds]);
  return { leagues, predictions, games };
}

export interface MemberPrediction {
  pick: GameSide;
  game: Game;
  // null tant que le match n'a pas de vainqueur.
  result: PredictionResult | null;
}

export interface MemberPredictions {
  member: { id: string; username: string };
  predictions: MemberPrediction[];
  total: number;
  pageCount: number;
  page: number;
}

export interface MemberPredictionsOptions {
  betId?: string;
  page?: string;
  pageSize?: string;
}

// Une page des pronostics d'un membre de la ligue, du match le plus récent au plus ancien,
// limitée à la période d'un pari si betId est donné. Renvoie null si la ligue, l'un des deux
// joueurs ou le pari manque : même réponse dans tous les cas, on n'apprend rien de la ligue.
export async function getMemberPredictionsInLeague(
  db: PrismaClient,
  leagueId: string,
  viewerId: string,
  memberId: string,
  options: MemberPredictionsOptions,
  now: Date = new Date(),
): Promise<MemberPredictions | null> {
  const memberships = await db.leagueMember.findMany({
    where: { leagueId, userId: { in: [viewerId, memberId] } },
    select: {
      userId: true,
      joinedAt: true,
      user: { select: { name: true, username: true, displayUsername: true } },
    },
  });
  const viewer = memberships.find((m) => m.userId === viewerId);
  const member = memberships.find((m) => m.userId === memberId);
  if (!viewer || !member) {
    return null;
  }

  let period: Prisma.DateTimeFilter<"Game">;
  if (options.betId === undefined) {
    // Comme le classement de la ligue : les matchs d'avant l'arrivée du membre ne comptent pas.
    const seasonStart = getParisDayRange(SEASON_START).start;
    const from = member.joinedAt > seasonStart ? member.joinedAt : seasonStart;
    period = { gte: from };
  } else {
    const bet = await db.bet.findFirst({
      where: { id: options.betId, leagueId, participants: { some: { userId: memberId } } },
      select: { startDay: true, endDay: true },
    });
    if (!bet) {
      return null;
    }
    // Comme getBetRanking : tous les participants partent du premier jour du pari.
    period = { gte: getParisDayRange(bet.startDay).start, lt: getParisDayRange(bet.endDay).end };
  }

  // Les pronos d'un autre sur les matchs à venir ne quittent pas la base : total et pages restent justes.
  const startsAt = viewerId === memberId ? period : { ...period, lte: now };
  const where: Prisma.PredictionWhereInput = { userId: memberId, game: { startsAt } };

  const pageSize = parseHistoryPageSize(options.pageSize);
  const total = await db.prediction.count({ where });
  const pageCount = getHistoryPageCount(total, pageSize);
  const page = clampHistoryPage(parseHistoryPage(options.page), pageCount);

  const rows = await db.prediction.findMany({
    where,
    select: SEASON_PREDICTION_SELECT,
    orderBy: [{ game: { startsAt: "desc" } }, { game: { id: "desc" } }],
    skip: (page - 1) * pageSize,
    take: pageSize,
  });

  // Filet de sécurité : un prono encore caché ne sort jamais d'ici, même si le filtre SQL change.
  const predictions = rows
    .filter(({ game }) => isPredictionVisible(game, memberId, viewerId, now))
    .map(({ pick, game }) => ({ pick, game, result: getPredictionResult(game, pick) }));

  return {
    member: {
      id: memberId,
      username: member.user.displayUsername ?? member.user.username ?? member.user.name,
    },
    predictions,
    total,
    pageCount,
    page,
  };
}
