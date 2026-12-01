import { getPredictionResult, type Game, type GameSide, type PredictionResult } from "@repo/core";

import { classNames } from "../components/class-names";
import styles from "./PredictionResultLabel.module.css";

const LABELS: Record<PredictionResult, string> = {
  correct: "Bon",
  wrong: "Faux",
};

interface PredictionResultLabelProps {
  game: Pick<Game, "status" | "homeScore" | "visitorScore">;
  pick: GameSide;
}

export function PredictionResultLabel({ game, pick }: PredictionResultLabelProps) {
  const result = getPredictionResult(game, pick);
  if (result === null) {
    return null;
  }
  return (
    <p className={classNames(styles.result, styles[result])}>
      <span className="visually-hidden">Pronostic : </span>
      {LABELS[result]}
    </p>
  );
}
