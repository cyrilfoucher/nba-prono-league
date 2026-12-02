import type { SeasonPrediction } from "@repo/db";

import { PredictionItem } from "./PredictionItem";
import styles from "./PredictionList.module.css";

interface PredictionListProps {
  // Déjà triés par la base, du plus récent au plus ancien.
  predictions: SeasonPrediction[];
}

export function PredictionList({ predictions }: PredictionListProps) {
  return (
    <ul className={styles.list}>
      {predictions.map((prediction) => (
        <PredictionItem key={prediction.game.id} prediction={prediction} />
      ))}
    </ul>
  );
}
