import { BET_MIN_PARTICIPANTS } from "@repo/core";

import {
  BET_STATUS_LABELS,
  formatBetPeriod,
  formatLosers,
  formatParticipantCount,
} from "../format";
import { BetMembershipButton } from "./BetMembershipButton";
import type { CurrentBetData } from "./bet-data";
import styles from "./BetSection.module.css";
import { LeagueRankingTable, type RankingRowHref } from "./LeagueRankingTable";
import { getRowUsernames } from "./ranking-rows";

const BET_LEGEND =
  "1 point par bon vainqueur. Seuls les matchs terminés pendant la période du pari comptent.";

interface CurrentBetProps {
  current: CurrentBetData;
  currentUserId: string;
  // Lien de chaque ligne du classement vers les pronos du participant sur la période.
  rowHref?: RankingRowHref;
}

export function CurrentBet({ current, currentUserId, rowHref }: CurrentBetProps) {
  const { bet, status } = current;
  return (
    <div className={styles.block}>
      <div className={styles.betHeader}>
        <h3 className={styles.stake}>{bet.stake}</h3>
        <span className={styles.status}>{BET_STATUS_LABELS[status]}</span>
      </div>
      <p className={styles.period}>{formatBetPeriod(bet.startDay, bet.endDay)}</p>
      {status === "a-venir" && <UpcomingBet current={current} currentUserId={currentUserId} />}
      {status === "annule" && <p className={styles.notice}>Pari annulé : pas assez d'inscrits.</p>}
      {(status === "en-cours" || status === "termine") && (
        <BetRanking current={current} currentUserId={currentUserId} rowHref={rowHref} />
      )}
    </div>
  );
}

function UpcomingBet({ current, currentUserId }: CurrentBetProps) {
  const { participants } = current.bet;
  const isParticipant = participants.some((participant) => participant.id === currentUserId);
  return (
    <>
      <p className={styles.notice}>
        Le pari démarre s'il compte au moins {BET_MIN_PARTICIPANTS} inscrits au premier jour. Les
        inscriptions ferment à ce moment-là.
      </p>
      <h4 className={styles.subTitle}>{formatParticipantCount(participants.length)}</h4>
      {participants.length > 0 && (
        <ul className={styles.participants}>
          {participants.map((participant) => (
            <li key={participant.id} className={styles.participant}>
              {participant.username}
            </li>
          ))}
        </ul>
      )}
      <BetMembershipButton betId={current.bet.id} isParticipant={isParticipant} />
    </>
  );
}

function BetRanking({ current, currentUserId, rowHref }: CurrentBetProps) {
  const { bet, status, rows, loserIds } = current;
  const headingId = `classement-pari-${bet.id}`;
  const loserNames = getRowUsernames(rows, loserIds);
  const provisional = status === "en-cours";
  return (
    <>
      {loserNames.length > 0 && (
        <p className={styles.losers}>{formatLosers(loserNames, { provisional })}</p>
      )}
      <h4 id={headingId} className={styles.subTitle}>
        {status === "termine" ? "Classement final" : "Classement du pari"}
      </h4>
      {rows.length === 0 ? (
        <p className={styles.notice}>Aucun classement disponible pour ce pari.</p>
      ) : (
        <LeagueRankingTable
          labelledBy={headingId}
          rows={rows}
          currentUserId={currentUserId}
          legend={BET_LEGEND}
          loserIds={loserIds}
          provisionalLosers={provisional}
          rowHref={rowHref}
        />
      )}
    </>
  );
}
