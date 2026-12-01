import { isPredictionOpen, type GameSide } from "@repo/core";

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
