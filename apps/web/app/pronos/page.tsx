import {
  DEFAULT_HISTORY_RESULT_FILTER,
  getLeagueRanking,
  getPredictionStats,
  parseHistoryPage,
  parseHistoryPageSize,
  parseHistoryResultFilter,
  parseHistorySort,
} from "@repo/core";
import {
  getLeagueStandingsOfUser,
  getPredictionHistoryOfUser,
  getSeasonPredictionsOfUser,
  prisma,
  type PredictionHistoryOptions,
} from "@repo/db";
import type { Metadata } from "next";
import { connection } from "next/server";

import { requireCurrentUser } from "../accounts/session";
import { Card } from "../components/Card";
import { EmptyState } from "../components/EmptyState";
import { HistoryControls } from "./HistoryControls";
import { HISTORY_ANCHOR, HISTORY_PARAMS, historyHref } from "./history-href";
import { HistoryPagination } from "./HistoryPagination";
import { LeaguePositions, type LeaguePosition } from "./LeaguePositions";
import styles from "./page.module.css";
import { PredictionList } from "./PredictionList";
import { PredictionSummary } from "./PredictionSummary";

export const metadata: Metadata = {
  title: "Mes pronos · PronoLeague",
};

type SearchParams = Record<string, string | string[] | undefined>;

interface PredictionsPageProps {
  searchParams: Promise<SearchParams>;
}

// Un paramètre répété (?tri=a&tri=b) est ambigu : on le traite comme absent.
function readParam(searchParams: SearchParams, name: string): string | undefined {
  const value = searchParams[name];
  return typeof value === "string" ? value : undefined;
}

export default async function PredictionsPage({ searchParams }: PredictionsPageProps) {
  await connection();
  const user = await requireCurrentUser("/pronos");
  const params = await searchParams;
  const requested: PredictionHistoryOptions = {
    page: parseHistoryPage(readParam(params, HISTORY_PARAMS.page)),
    pageSize: parseHistoryPageSize(readParam(params, HISTORY_PARAMS.pageSize)),
    filter: parseHistoryResultFilter(readParam(params, HISTORY_PARAMS.filter)),
    sort: parseHistorySort(readParam(params, HISTORY_PARAMS.sort)),
  };
  const [seasonPredictions, history, standings] = await Promise.all([
    getSeasonPredictionsOfUser(prisma, user.id),
    getPredictionHistoryOfUser(prisma, user.id, requested),
    getLeagueStandingsOfUser(prisma, user.id),
  ]);
  const query: PredictionHistoryOptions = { ...requested, page: history.page };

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
        <Card as="section" aria-labelledby={HISTORY_ANCHOR}>
          <h2 id={HISTORY_ANCHOR} className={styles.sectionTitle}>
            Historique
          </h2>
          {seasonPredictions.length === 0 ? (
            <EmptyState
              message="Aucun pronostic pour l'instant"
              action={{ href: "/", label: "Voir les matchs", variant: "primary" }}
            />
          ) : (
            <>
              <HistoryControls query={query} />
              {history.total === 0 ? (
                <EmptyState
                  message="Aucun prono pour ce filtre"
                  action={{
                    href: historyHref({
                      ...query,
                      filter: DEFAULT_HISTORY_RESULT_FILTER,
                      page: 1,
                    }),
                    label: "Voir tous les pronos",
                  }}
                />
              ) : (
                <>
                  <PredictionList predictions={history.predictions} />
                  <HistoryPagination query={query} pageCount={history.pageCount} />
                </>
              )}
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
