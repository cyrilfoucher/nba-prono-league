import { DisabledButton } from "../../components/DisabledButton";
import { EmptyState } from "../../components/EmptyState";
import { DEMO_RESTRICTION_MESSAGES } from "../../demo/accounts";
import { BetHistory } from "./BetHistory";
import type { CurrentBetData, PastBetData } from "./bet-data";
import styles from "./BetSection.module.css";
import { CreateBetForm } from "./CreateBetForm";
import { CurrentBet } from "./CurrentBet";
import type { RankingRowHref } from "./LeagueRankingTable";

interface BetSectionProps {
  // id du titre de la section, qui sert aussi de nom à la carte.
  headingId: string;
  leagueId: string;
  currentUserId: string;
  isCreator: boolean;
  isDemo: boolean;
  current: CurrentBetData | undefined;
  past: PastBetData[];
  // Lien de chaque ligne du classement du pari affiché.
  currentRowHref?: RankingRowHref;
}

export function BetSection({
  headingId,
  leagueId,
  currentUserId,
  isCreator,
  isDemo,
  current,
  past,
  currentRowHref,
}: BetSectionProps) {
  const hasOpenBet = current?.status === "a-venir" || current?.status === "en-cours";
  return (
    <div className={styles.section}>
      <h2 id={headingId} className={styles.title}>
        Pari
      </h2>
      {current === undefined ? (
        <EmptyState
          message="Aucun pari pour l'instant"
          description="Le créateur de la ligue peut lancer un pari : un enjeu sur une période, offert par le ou les derniers du classement."
        />
      ) : (
        <CurrentBet current={current} currentUserId={currentUserId} rowHref={currentRowHref} />
      )}
      {isCreator && !hasOpenBet && (
        <div className={styles.block}>
          <h3 className={styles.blockTitle}>Lancer un pari</h3>
          {isDemo ? (
            <DisabledButton
              reason={DEMO_RESTRICTION_MESSAGES.createBet}
              reasonId="create-bet-disabled-reason"
            >
              Lancer le pari
            </DisabledButton>
          ) : (
            <CreateBetForm leagueId={leagueId} />
          )}
        </div>
      )}
      {past.length > 0 && <BetHistory bets={past} />}
    </div>
  );
}
