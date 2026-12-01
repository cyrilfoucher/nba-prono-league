import type { SavePredictionResult } from "@repo/db";

type SavePredictionError = Extract<SavePredictionResult, { ok: false }>["error"];

export type PredictionFailure = SavePredictionError | "invalid";

const PREDICTION_MESSAGES: Record<PredictionFailure, string> = {
  "prediction-locked": "Pronostics fermés pour ce match.",
  "game-not-found": "Match introuvable.",
  invalid: "Pronostic invalide.",
};

export function getPredictionErrorMessage(error: PredictionFailure): string {
  return PREDICTION_MESSAGES[error];
}
