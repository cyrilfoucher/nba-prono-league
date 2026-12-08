import { getWinner, type Game, type GameAdvice, type GameSide, type Team } from "@repo/core";
import type { ReactNode } from "react";

import { GameAdviceNote } from "../advice/GameAdviceNote";
import { Card } from "../components/Card";
import { formatShortDate, formatTime } from "./format";
import styles from "./GameCard.module.css";
import { GameStatusLabel } from "./GameStatusLabel";
import { PredictionPicker, type PickerTeam } from "./PredictionPicker";
import { PredictionResultLabel } from "./PredictionResultLabel";
import { getTeamColors } from "./team-colors";
import { TeamLine } from "./TeamLine";
import { getTeamResult } from "./team-result";

interface GameCardProps {
  game: Game;
  pick: GameSide | null;
  advice: GameAdvice | null;
  isOpen: boolean;
  path: string;
  // Présent seulement pour un visiteur.
  signInHref?: string;
}

// Le composant client ne reçoit que ce qu'il affiche.
function pickerTeam({ name, abbreviation }: Team): PickerTeam {
  return { name, abbreviation };
}

// null : rien à afficher, pas même le séparateur (visiteur sur un match fermé).
function renderPrediction({ game, pick, isOpen, path, signInHref }: GameCardProps): ReactNode {
  if (signInHref !== undefined && !isOpen) {
    return null;
  }
  if (signInHref === undefined && pick === null && !isOpen) {
    return <p className={styles.noPick}>Pas de pronostic</p>;
  }
  return (
    <>
      <PredictionPicker
        gameId={game.id}
        homeTeam={pickerTeam(game.homeTeam)}
        visitorTeam={pickerTeam(game.visitorTeam)}
        pick={pick}
        isOpen={isOpen}
        path={path}
        signInHref={signInHref}
      />
      {pick !== null && <PredictionResultLabel game={game} pick={pick} />}
    </>
  );
}

export function GameCard(props: GameCardProps) {
  const { game, advice, isOpen } = props;
  const { homeTeam, visitorTeam, status, startsAt } = game;
  const winner = getWinner(game);
  const showScore = status === "in_progress" || status === "final";
  const time = formatTime(startsAt);
  const accent = `linear-gradient(90deg, ${getTeamColors(homeTeam.abbreviation).primary}, ${
    getTeamColors(visitorTeam.abbreviation).primary
  })`;
  const prediction = renderPrediction(props);

  return (
    <Card as="article" accent={accent} aria-label={`${homeTeam.name} contre ${visitorTeam.name}`}>
      <div className={styles.meta}>
        <GameStatusLabel status={status} time={time} />
        <time className={styles.date} dateTime={startsAt.toISOString()}>
          {formatShortDate(startsAt)}
          {status === "scheduled" ? "" : ` · ${time}`}
        </time>
      </div>
      <ul className={styles.teams}>
        <TeamLine
          team={homeTeam}
          sideLabel="domicile"
          score={game.homeScore}
          showScore={showScore}
          result={getTeamResult("home", winner)}
        />
        <TeamLine
          team={visitorTeam}
          sideLabel="extérieur"
          score={game.visitorScore}
          showScore={showScore}
          result={getTeamResult("visitor", winner)}
        />
      </ul>
      {prediction !== null && <div className={styles.prediction}>{prediction}</div>}
      {advice !== null && isOpen && (
        <GameAdviceNote
          advice={advice}
          homeTeamName={homeTeam.name}
          visitorTeamName={visitorTeam.name}
        />
      )}
    </Card>
  );
}
