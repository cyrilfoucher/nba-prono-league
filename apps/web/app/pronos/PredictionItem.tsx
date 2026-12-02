import { getWinner } from "@repo/core";
import type { SeasonPrediction } from "@repo/db";

import { formatShortDate, formatTime } from "../games/format";
import { GameStatusLabel } from "../games/GameStatusLabel";
import { PredictionResultLabel } from "../games/PredictionResultLabel";
import { TeamLine } from "../games/TeamLine";
import { getTeamResult } from "../games/team-result";
import styles from "./PredictionItem.module.css";

interface PredictionItemProps {
  prediction: SeasonPrediction;
}

export function PredictionItem({ prediction }: PredictionItemProps) {
  const { game, pick } = prediction;
  const { homeTeam, visitorTeam, status, startsAt } = game;
  const winner = getWinner(game);
  const showScore = status === "in_progress" || status === "final";
  const time = formatTime(startsAt);
  const pickedTeam = pick === "home" ? homeTeam : visitorTeam;

  return (
    <li className={styles.item}>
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
      <div className={styles.prediction}>
        <p className={styles.pick}>
          Choix : <strong>{pickedTeam.name}</strong>
        </p>
        <PredictionResultLabel game={game} pick={pick} showPending />
      </div>
    </li>
  );
}
