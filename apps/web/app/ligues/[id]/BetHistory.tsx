import { BET_STATUS_LABELS, formatBetPeriod, formatLosers } from "../format";
import type { PastBetData } from "./bet-data";
import styles from "./BetSection.module.css";

interface BetHistoryProps {
  bets: PastBetData[];
}

// Les paris arrivent déjà du plus récent au plus ancien.
export function BetHistory({ bets }: BetHistoryProps) {
  return (
    <div className={styles.block}>
      <h3 className={styles.blockTitle}>Paris précédents</h3>
      <ul className={styles.history}>
        {bets.map(({ bet, status, loserNames }) => (
          <li key={bet.id} className={styles.historyItem}>
            <p className={styles.historyStake}>{bet.stake}</p>
            <p className={styles.period}>
              {formatBetPeriod(bet.startDay, bet.endDay, { withYear: true })}
            </p>
            <p className={status === "termine" ? styles.losers : styles.notice}>
              {status === "termine" && loserNames.length > 0
                ? formatLosers(loserNames)
                : BET_STATUS_LABELS[status]}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}
