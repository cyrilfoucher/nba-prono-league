import { getCurrentParisDay, isAvailableDay, isPredictionOpen, type GameSide } from "@repo/core";
import { getGamesOfDay, getPredictionsOfUser, prisma } from "@repo/db";

import { withNextPath } from "./accounts/redirect";
import { getCurrentUser } from "./accounts/session";
import { DemoInvite } from "./demo/DemoInvite";
import { DayPicker, dayHref } from "./games/DayPicker";
import { EmptyState } from "./games/EmptyState";
import { formatLongDay } from "./games/format";
import { GameCard } from "./games/GameCard";
import styles from "./page.module.css";

interface GamesOfDayPageProps {
  searchParams: Promise<{ jour?: string | string[] }>;
}

export default async function GamesOfDayPage({ searchParams }: GamesOfDayPageProps) {
  const { jour } = await searchParams;
  const today = getCurrentParisDay();
  // Un jour absent, invalide ou hors des jours disponibles renvoie vers aujourd'hui.
  const day = typeof jour === "string" && isAvailableDay(jour, today) ? jour : today;
  const path = day === today ? "/" : dayHref(day);
  const [games, user] = await Promise.all([getGamesOfDay(prisma, day), getCurrentUser()]);

  const picks = new Map<number, GameSide>();
  if (user !== null) {
    const predictions = await getPredictionsOfUser(
      prisma,
      user.id,
      games.map((game) => game.id),
    );
    for (const prediction of predictions) {
      picks.set(prediction.gameId, prediction.pick);
    }
  }
  const signInHref = user === null ? withNextPath("/connexion", path) : undefined;

  return (
    <div className={styles.page}>
      <div className={styles.heading}>
        <h1 className={styles.title}>Matchs</h1>
        <p className={styles.date}>{formatLongDay(day)}</p>
      </div>
      {user === null && <DemoInvite />}
      <DayPicker selectedDay={day} today={today} />
      {games.length > 0 ? (
        <div className={styles.grid}>
          {games.map((game) => (
            <GameCard
              key={game.id}
              game={game}
              pick={picks.get(game.id) ?? null}
              isOpen={isPredictionOpen(game)}
              path={path}
              signInHref={signInHref}
            />
          ))}
        </div>
      ) : (
        <EmptyState todayHref={day === today ? undefined : dayHref(today)} />
      )}
    </div>
  );
}
