import type { Game } from "../games/types";
import { getWinner, type GameSide } from "../games/winner";

export type PredictionResult = "correct" | "wrong";

export function isPredictionOpen(
  game: Pick<Game, "status" | "startsAt">,
  now: Date = new Date(),
): boolean {
  return game.status === "scheduled" && now < game.startsAt;
}

// Le prono d'un autre joueur reste caché jusqu'au coup d'envoi, quel que soit le statut du match :
// un match reporté ou annulé peut être reprogrammé et rouvert aux pronos.
export function isPredictionVisible(
  game: Pick<Game, "startsAt">,
  ownerId: string,
  viewerId: string,
  now: Date = new Date(),
): boolean {
  if (ownerId === viewerId) {
    return true;
  }
  return now >= game.startsAt;
}

export type PredictionResultGame = Pick<Game, "status" | "homeScore" | "visitorScore">;

export function getPredictionResult(
  game: PredictionResultGame,
  pick: GameSide,
): PredictionResult | null {
  const winner = getWinner(game);
  if (winner === null) {
    return null;
  }
  return winner === pick ? "correct" : "wrong";
}
