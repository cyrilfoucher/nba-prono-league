import { getLeagueRanking, getPredictionStats } from "@repo/core";
import { getLeagueStandingsOfUser, getSeasonPredictionsOfUser, prisma } from "@repo/db";
import type { Metadata } from "next";
import { connection } from "next/server";

import { requireCurrentUser } from "../accounts/session";
import { Card } from "../components/Card";
import { LeaguePositions, type LeaguePosition } from "./LeaguePositions";
import { NoPredictions } from "./NoPredictions";
import styles from "./page.module.css";
import { PredictionList } from "./PredictionList";
import { PredictionSummary } from "./PredictionSummary";

export const metadata: Metadata = {
  title: "Mes pronos · PronoLeague",
};

export default async function PredictionsPage() {
  await connection();
  const user = await requireCurrentUser("/pronos");
  const [seasonPredictions, standings] = await Promise.all([
    getSeasonPredictionsOfUser(prisma, user.id),
    getLeagueStandingsOfUser(prisma, user.id),
  ]);

  const positions: LeaguePosition[] = [];
  for (const league of standings.leagues) {
    const entry = getLeagueRanking(league.members, standings.predictions, standings.games).find(
      (ranking) => ranking.userId === user.id,
    );
    if (entry !== undefined) {
      positions.push({
        id: league.id,
        name: league.name,
        memberCount: league.members.length,
        entry,
      });
    }
  }
  const stats = getPredictionStats(seasonPredictions);

  return (
    <div className={styles.page}>
      <h1 className={styles.title}>Mes pronos</h1>
      <div className={styles.grid}>
        <div className={styles.aside}>
          <Card as="section" accent="var(--color-accent-gradient)" aria-labelledby="mes-ligues">
            <h2 id="mes-ligues" className={styles.sectionTitle}>
              Mes ligues
            </h2>
            <LeaguePositions positions={positions} />
          </Card>
          <Card as="section" aria-labelledby="bilan">
            <h2 id="bilan" className={styles.sectionTitle}>
              Bilan
            </h2>
            <PredictionSummary stats={stats} />
          </Card>
        </div>
        <Card as="section" aria-labelledby="historique">
          <h2 id="historique" className={styles.sectionTitle}>
            Historique
          </h2>
          {seasonPredictions.length === 0 ? (
            <NoPredictions />
          ) : (
            <PredictionList predictions={seasonPredictions} />
          )}
        </Card>
      </div>
    </div>
  );
}
