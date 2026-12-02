import type { GameSide } from "@repo/core";

export type TeamResult = "winner" | "loser" | "none";

// Style d'une ligne d'équipe selon le vainqueur donné par getWinner.
export function getTeamResult(side: GameSide, winner: GameSide | null): TeamResult {
  if (winner === null) {
    return "none";
  }
  return side === winner ? "winner" : "loser";
}
