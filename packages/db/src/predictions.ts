import {
  clampHistoryPage,
  getHistoryPageCount,
  getParisDayRange,
  isPredictionOpen,
  SEASON_START,
  type Game,
  type GameSide,
  type HistoryPageSize,
  type HistoryResultFilter,
  type HistorySort,
  type RankingGame,
  type RankingPrediction,
} from "@repo/core";

import type { Prisma, PrismaClient } from "./generated/prisma/client";
import { isUniqueViolation } from "./prisma-errors";

export type SavePredictionResult =
  { ok: true } | { ok: false; error: "game-not-found" | "prediction-locked" };

export interface UserPrediction {
  gameId: number;
  pick: GameSide;
  createdAt: Date;
  updatedAt: Date | null;
}

// Le match est relu en base : seul le serveur décide si le pronostic est encore ouvert.
export async function savePrediction(
  db: PrismaClient,
  userId: string,
  gameId: number,
  pick: GameSide,
  now: Date = new Date(),
): Promise<SavePredictionResult> {
  const game = await db.game.findUnique({
    where: { id: gameId },
    select: { status: true, startsAt: true },
  });
  if (!game) {
    return { ok: false, error: "game-not-found" };
  }
  if (!isPredictionOpen(game, now)) {
    return { ok: false, error: "prediction-locked" };
  }

  const existing = await db.prediction.findUnique({
    where: { userId_gameId: { userId, gameId } },
    select: { pick: true },
  });
  if (existing === null) {
    try {
      await db.prediction.create({ data: { userId, gameId, pick, createdAt: now } });
      return { ok: true };
    } catch (error) {
      // Une autre requête du même joueur vient de créer le pronostic : on le met à jour.
      if (!isUniqueViolation(error)) {
        throw error;
      }
    }
  } else if (existing.pick === pick) {
    return { ok: true };
  }

  // Le filtre sur pick évite de marquer comme modifié un pronostic resté identique.
  await db.prediction.updateMany({
    where: { userId, gameId, pick: { not: pick } },
    data: { pick, updatedAt: now },
  });
  return { ok: true };
}

export async function getPredictionsOfUser(
  db: PrismaClient,
  userId: string,
  gameIds: number[],
): Promise<UserPrediction[]> {
  if (gameIds.length === 0) {
    return [];
  }
  return db.prediction.findMany({
    where: { userId, gameId: { in: gameIds } },
    select: { gameId: true, pick: true, createdAt: true, updatedAt: true },
  });
}

export interface FinalPredictions {
  predictions: RankingPrediction[];
  games: RankingGame[];
}

// Pronostics des joueurs sur les matchs terminés de la saison en cours, avec ces matchs, en une
// seule requête : les pronostics sur les matchs à venir ne quittent jamais la base.
export async function getFinalPredictionsOfUsers(
  db: PrismaClient,
  userIds: string[],
): Promise<FinalPredictions> {
  if (userIds.length === 0) {
    return { predictions: [], games: [] };
  }
  const { start } = getParisDayRange(SEASON_START);
  const rows = await db.prediction.findMany({
    where: { userId: { in: userIds }, game: { status: "final", startsAt: { gte: start } } },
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
  return { predictions, games: [...games.values()] };
}

export interface SeasonPrediction {
  pick: GameSide;
  game: Game;
}

const TEAM_SELECT = { id: true, name: true, abbreviation: true, conference: true } as const;

export const SEASON_PREDICTION_SELECT = {
  pick: true,
  game: {
    select: {
      id: true,
      startsAt: true,
      status: true,
      homeScore: true,
      visitorScore: true,
      isNbaCupFinal: true,
      homeTeam: { select: TEAM_SELECT },
      visitorTeam: { select: TEAM_SELECT },
    },
  },
} as const satisfies Prisma.PredictionSelect;

// Tous les pronostics du joueur sur la saison en cours, quel que soit le statut du match,
// du match le plus récent au plus ancien.
export async function getSeasonPredictionsOfUser(
  db: PrismaClient,
  userId: string,
): Promise<SeasonPrediction[]> {
  const { start } = getParisDayRange(SEASON_START);
  return db.prediction.findMany({
    where: { userId, game: { startsAt: { gte: start } } },
    select: SEASON_PREDICTION_SELECT,
    orderBy: { game: { startsAt: "desc" } },
  });
}

export interface PredictionHistoryOptions {
  page: number;
  pageSize: HistoryPageSize;
  filter: HistoryResultFilter;
  sort: HistorySort;
}

export interface PredictionHistoryPage {
  predictions: SeasonPrediction[];
  total: number;
  pageCount: number;
  page: number;
}

// Les filtres « bons » et « rates » traduisent en SQL la règle de getWinner (packages/core/src/games/winner.ts),
// que Prisma ne peut pas appeler : toute modification de l'une doit être reportée dans l'autre.
function getHistoryResultWhere(
  db: PrismaClient,
  filter: HistoryResultFilter,
): Prisma.PredictionWhereInput {
  const { homeScore, visitorScore } = db.game.fields;
  switch (filter) {
    case "tous":
      return {};
    case "en-attente":
      return { game: { status: { not: "final" } } };
    case "bons":
      return {
        OR: [
          { pick: "home", game: { status: "final", homeScore: { gt: visitorScore } } },
          { pick: "visitor", game: { status: "final", visitorScore: { gt: homeScore } } },
        ],
      };
    case "rates":
      return {
        OR: [
          { pick: "home", game: { status: "final", homeScore: { lt: visitorScore } } },
          { pick: "visitor", game: { status: "final", visitorScore: { lt: homeScore } } },
        ],
      };
  }
}

// Une page de l'historique du joueur sur la saison en cours. La page demandée est ramenée à la
// dernière page existante si elle la dépasse.
export async function getPredictionHistoryOfUser(
  db: PrismaClient,
  userId: string,
  { page, pageSize, filter, sort }: PredictionHistoryOptions,
): Promise<PredictionHistoryPage> {
  const { start } = getParisDayRange(SEASON_START);
  const where: Prisma.PredictionWhereInput = {
    AND: [{ userId, game: { startsAt: { gte: start } } }, getHistoryResultWhere(db, filter)],
  };

  const total = await db.prediction.count({ where });
  const pageCount = getHistoryPageCount(total, pageSize);
  const shownPage = clampHistoryPage(page, pageCount);

  const dir = sort === "recents" ? "desc" : "asc";
  const predictions = await db.prediction.findMany({
    where,
    select: SEASON_PREDICTION_SELECT,
    // L'id départage deux matchs à la même heure : sans lui, l'ordre entre pages n'est pas stable.
    orderBy: [{ game: { startsAt: dir } }, { game: { id: dir } }],
    skip: (shownPage - 1) * pageSize,
    take: pageSize,
  });

  return { predictions, total, pageCount, page: shownPage };
}
