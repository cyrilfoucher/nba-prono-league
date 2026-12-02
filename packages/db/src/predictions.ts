import {
  getParisDayRange,
  isPredictionOpen,
  SEASON_START,
  type Game,
  type GameSide,
  type RankingGame,
  type RankingPrediction,
} from "@repo/core";

import type { PrismaClient } from "./generated/prisma/client";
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

// Tous les pronostics du joueur sur la saison en cours, quel que soit le statut du match,
// du match le plus récent au plus ancien.
export async function getSeasonPredictionsOfUser(
  db: PrismaClient,
  userId: string,
): Promise<SeasonPrediction[]> {
  const { start } = getParisDayRange(SEASON_START);
  return db.prediction.findMany({
    where: { userId, game: { startsAt: { gte: start } } },
    select: {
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
    },
    orderBy: { game: { startsAt: "desc" } },
  });
}
