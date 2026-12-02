import type { GameSide } from "../games/winner";
import { getPredictionResult, type PredictionResultGame } from "./rules";

export interface StatsPrediction {
  game: PredictionResultGame;
  pick: GameSide;
}

export interface PredictionStats {
  finished: number;
  correct: number;
  successRate: number | null;
}

export function getPredictionStats(predictions: StatsPrediction[]): PredictionStats {
  let finished = 0;
  let correct = 0;
  for (const prediction of predictions) {
    const result = getPredictionResult(prediction.game, prediction.pick);
    if (result === null) {
      continue;
    }
    finished++;
    if (result === "correct") {
      correct++;
    }
  }
  return { finished, correct, successRate: finished === 0 ? null : correct / finished };
}
