import type { GameAdvice } from "@repo/core";

export const CONFIDENCE_LABELS: Record<GameAdvice["confidence"], string> = {
  low: "faible",
  medium: "moyenne",
  high: "forte",
};
