import type { GameStatus } from "@repo/core";

// Libellé quand le résultat n’est pas encore connu.
export function getPendingLabel(status: GameStatus): string {
  switch (status) {
    case "postponed":
    case "canceled":
      return "Non joué";
    case "in_progress":
      return "En cours";
    default:
      return "À venir";
  }
}
