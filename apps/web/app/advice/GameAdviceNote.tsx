import type { GameAdvice } from "@repo/core";

import { CONFIDENCE_LABELS } from "./confidence-label";
import styles from "./GameAdviceNote.module.css";

interface GameAdviceNoteProps {
  advice: GameAdvice;
  homeTeamName: string;
  visitorTeamName: string;
}

// Lecture seule : le conseil ne choisit ni ne pré-remplit jamais le pronostic.
export function GameAdviceNote({ advice, homeTeamName, visitorTeamName }: GameAdviceNoteProps) {
  const winnerName = advice.winner === "home" ? homeTeamName : visitorTeamName;

  return (
    <div className={styles.note}>
      <p className={styles.title}>Avis de l&apos;IA</p>
      <dl className={styles.facts}>
        <div className={styles.fact}>
          <dt className={styles.term}>Vainqueur proposé</dt>
          <dd className={styles.value}>{winnerName}</dd>
        </div>
        <div className={styles.fact}>
          <dt className={styles.term}>Confiance</dt>
          <dd className={styles.value}>{CONFIDENCE_LABELS[advice.confidence]}</dd>
        </div>
      </dl>
      <p className={styles.explanation}>{advice.explanation}</p>
      <p className={styles.disclaimer}>
        Avis indicatif généré par une IA à partir des statistiques de la saison. Le pronostic reste
        au choix du joueur.
      </p>
    </div>
  );
}
