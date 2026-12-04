import { getLeaguesOfUser, prisma } from "@repo/db";
import type { Metadata } from "next";
import { connection } from "next/server";

import { requireCurrentUser } from "../accounts/session";
import { Button } from "../components/Button";
import { DisabledButton } from "../components/DisabledButton";
import { DEMO_RESTRICTION_MESSAGES } from "../demo/accounts";
import { LeagueCard } from "./LeagueCard";
import styles from "./page.module.css";

export const metadata: Metadata = {
  title: "Mes ligues · PronoLeague",
};

export default async function LeaguesPage() {
  await connection();
  const user = await requireCurrentUser("/ligues");
  const leagues = await getLeaguesOfUser(prisma, user.id);

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1 className={styles.title}>Mes ligues</h1>
        <div className={styles.actions}>
          {user.isDemo ? (
            <>
              <DisabledButton
                reason={DEMO_RESTRICTION_MESSAGES.createLeague}
                reasonId="create-league-disabled-reason"
              >
                Créer une ligue
              </DisabledButton>
              <DisabledButton
                variant="secondary"
                reason={DEMO_RESTRICTION_MESSAGES.joinLeague}
                reasonId="join-league-disabled-reason"
              >
                Rejoindre une ligue
              </DisabledButton>
            </>
          ) : (
            <>
              <Button href="/ligues/creer">Créer une ligue</Button>
              <Button href="/ligues/rejoindre" variant="secondary">
                Rejoindre une ligue
              </Button>
            </>
          )}
        </div>
      </div>
      {leagues.length === 0 ? (
        <div className={styles.empty}>
          <p className={styles.emptyTitle}>Aucune ligue pour l'instant</p>
          <p className={styles.emptyText}>
            Une ligue réunit des amis autour des mêmes pronostics. Il suffit d'en créer une, ou de
            la rejoindre avec un code d'invitation.
          </p>
        </div>
      ) : (
        <ul className={styles.list}>
          {leagues.map((league) => (
            <LeagueCard key={league.id} league={league} />
          ))}
        </ul>
      )}
    </div>
  );
}
