import type { PredictionStats } from "@repo/core";

import { formatSuccessRate } from "./format";
import styles from "./PredictionSummary.module.css";

interface PredictionSummaryProps {
  stats: PredictionStats;
}

export function PredictionSummary({ stats }: PredictionSummaryProps) {
  return (
    <>
      <dl className={styles.list}>
        <div className={styles.item}>
          <dt className={styles.label}>Pronos terminés</dt>
          <dd className={styles.value}>{stats.finished}</dd>
        </div>
        <div className={styles.item}>
          <dt className={styles.label}>Bons pronos</dt>
          <dd className={styles.value}>{stats.correct}</dd>
        </div>
        <div className={styles.item}>
          <dt className={styles.label}>Taux de réussite</dt>
          <dd className={styles.value}>
            {stats.successRate === null ? (
              <>
                <span aria-hidden>–</span>
                <span className="visually-hidden">non disponible</span>
              </>
            ) : (
              formatSuccessRate(stats.successRate)
            )}
          </dd>
        </div>
      </dl>
      <p className={styles.note}>
        Sur toute la saison. Dans une ligue, seuls les matchs commencés après l’arrivée comptent.
      </p>
    </>
  );
}
