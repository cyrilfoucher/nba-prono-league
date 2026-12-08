import type { Game, GameAdvice } from "@repo/core";

import type { PrismaClient } from "./generated/prisma/client";
import { isUniqueViolation } from "./prisma-errors";

// Fenêtre glissante plutôt que le jour de Paris : les matchs commencent souvent entre 1 h et
// 4 h du matin à Paris et seraient déjà joués quand leur jour arrive.
const ADVICE_WINDOW_MS = 36 * 60 * 60 * 1000;

// Matchs pas encore commencés dans les 36 prochaines heures, qui n'ont pas encore de conseil.
export async function getGamesNeedingAdvice(db: PrismaClient, now: Date): Promise<Game[]> {
  const end = new Date(now.getTime() + ADVICE_WINDOW_MS);
  return db.game.findMany({
    where: { status: "scheduled", startsAt: { gt: now, lte: end }, advice: null },
    include: { homeTeam: true, visitorTeam: true },
    orderBy: { startsAt: "asc" },
  });
}

// Renvoie false si le match a déjà un conseil, par exemple enregistré par un appel simultané.
export async function saveGameAdvice(
  db: PrismaClient,
  gameId: number,
  advice: GameAdvice,
  model: string,
): Promise<boolean> {
  try {
    await db.gameAdvice.create({
      data: {
        gameId,
        winner: advice.winner,
        confidence: advice.confidence,
        explanation: advice.explanation,
        model,
      },
    });
    return true;
  } catch (error) {
    if (isUniqueViolation(error)) {
      return false;
    }
    throw error;
  }
}
