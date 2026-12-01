import type { Game } from "../games/types";
import { getWinner, type GameSide } from "../games/winner";

export type PredictionResult = "correct" | "wrong";

export function isPredictionOpen(
  game: Pick<Game, "status" | "startsAt">,
  now: Date = new Date(),
): boolean {
  return game.status === "scheduled" && now < game.startsAt;
}

export function getPredictionResult(
  game: Pick<Game, "status" | "homeScore" | "visitorScore">,
  pick: GameSide,
): PredictionResult | null {
  const winner = getWinner(game);
  if (winner === null) {
    return null;
  }
  return winner === pick ? "correct" : "wrong";
}
