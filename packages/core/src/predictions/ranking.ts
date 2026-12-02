import type { GameSide } from "../games/winner";
import type { Game } from "../games/types";
import { getPredictionResult } from "./rules";

export interface RankingMember {
  userId: string;
  joinedAt: Date;
}

export interface RankingPrediction {
  userId: string;
  gameId: number;
  pick: GameSide;
}

export interface RankingEntry {
  userId: string;
  points: number;
  predictionCount: number;
  rank: number;
  // Vrai quand au moins un autre membre partage ce rang (ex æquo).
  isTied: boolean;
}

// Champs d'un match utiles au classement.
export type RankingGame = Pick<Game, "id" | "status" | "startsAt" | "homeScore" | "visitorScore">;

export function getLeagueRanking(
  members: RankingMember[],
  predictions: RankingPrediction[],
  games: RankingGame[],
): RankingEntry[] {
  const gamesById = new Map<number, (typeof games)[number]>();
  for (const game of games) {
    gamesById.set(game.id, game);
  }
  const entries: RankingEntry[] = [];
  for (const member of members) {
    let points = 0;
    let predictionCount = 0;
    for (const prediction of predictions) {
      if (prediction.userId !== member.userId) {
        continue;
      }
      const game = gamesById.get(prediction.gameId);
      if (game === undefined) {
        continue;
      }
      if (game.startsAt < member.joinedAt) {
        continue;
      }
      const result = getPredictionResult(game, prediction.pick);
      if (result === null) {
        continue;
      }
      predictionCount++;
      if (result === "correct") {
        points++;
      }
    }
    entries.push({ userId: member.userId, points, predictionCount, rank: 0, isTied: false });
  }

  entries.sort((a, b) => b.points - a.points);

  let previous: RankingEntry | undefined;
  for (const [index, entry] of entries.entries()) {
    entry.rank =
      previous !== undefined && previous.points === entry.points ? previous.rank : index + 1;
    previous = entry;
  }

  const membersByRank = new Map<number, number>();
  for (const entry of entries) {
    membersByRank.set(entry.rank, (membersByRank.get(entry.rank) ?? 0) + 1);
  }
  for (const entry of entries) {
    entry.isTied = (membersByRank.get(entry.rank) ?? 0) > 1;
  }

  return entries;
}
