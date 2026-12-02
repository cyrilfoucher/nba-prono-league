import {
  getPredictionResult,
  type GameSide,
  type PredictionResult,
  type PredictionResultGame,
} from "@repo/core";

import { classNames } from "../components/class-names";
import { getPendingLabel } from "./pending-label";
import styles from "./PredictionResultLabel.module.css";

const LABELS: Record<PredictionResult, string> = {
  correct: "Bon",
  wrong: "Faux",
};

interface PredictionResultLabelProps {
  game: PredictionResultGame;
  pick: GameSide;
  // Affiche « À venir », « En cours » ou « Non joué » quand le résultat n'est pas encore connu, au lieu de ne rien rendre.
  showPending?: boolean;
}

export function PredictionResultLabel({
  game,
  pick,
  showPending = false,
}: PredictionResultLabelProps) {
  const result = getPredictionResult(game, pick);
  if (result === null && !showPending) {
    return null;
  }
  return (
    <p className={classNames(styles.result, styles[result ?? "pending"])}>
      <span className="visually-hidden">Pronostic : </span>
      {result === null ? getPendingLabel(game.status) : LABELS[result]}
    </p>
  );
}
