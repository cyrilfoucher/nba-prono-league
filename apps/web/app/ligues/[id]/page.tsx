import { getLeagueRanking } from "@repo/core";
import {
  getFinalPredictionsOfUsers,
  getLeagueForMember,
  prisma,
  type LeagueDetail,
} from "@repo/db";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { cache } from "react";

import { requireCurrentUser } from "../../accounts/session";
import { isDemoLeagueCreator } from "../../demo/accounts";
import { NOT_FOUND_TITLE } from "../../not-found-title";
import { Card } from "../../components/Card";
import { CopyLinkButton } from "../CopyLinkButton";
import { MyLeaguesLink } from "../MyLeaguesLink";
import { formatMemberCount } from "../format";
import { LeagueRankingTable } from "./LeagueRankingTable";
import styles from "./page.module.css";
import { sortRankingRows, toRankingRows } from "./ranking-rows";

interface LeaguePageProps {
  params: Promise<{ id: string }>;
}

// cache() : generateMetadata et la page partagent la même lecture pendant un rendu.
const getLeague = cache(
  async (id: string): Promise<{ league: LeagueDetail | null; userId: string }> => {
    const user = await requireCurrentUser(`/ligues/${encodeURIComponent(id)}`);
    return { league: await getLeagueForMember(prisma, id, user.id), userId: user.id };
  },
);

// Même titre que la 404 pour une ligue introuvable ou un non-membre : rien n'est révélé.
export async function generateMetadata({ params }: LeaguePageProps): Promise<Metadata> {
  await connection();
  const { id } = await params;
  const { league } = await getLeague(id);
  return { title: league === null ? NOT_FOUND_TITLE : `${league.name} · PronoLeague` };
}

export default async function LeaguePage({ params }: LeaguePageProps) {
  await connection();
  const { id } = await params;
  const { league, userId } = await getLeague(id);
  if (league === null) {
    notFound();
  }
  const members = league.members.map((member) => ({
    userId: member.id,
    joinedAt: member.joinedAt,
  }));
  const { predictions, games } = await getFinalPredictionsOfUsers(
    prisma,
    members.map((member) => member.userId),
  );
  // Ligue de démo, repérée par le pseudo exact de son créateur (jamais par le nom affiché
  // ni par le nom de la ligue) : fermée aux vrais comptes, son code n'est pas affiché.
  const isDemoLeague = isDemoLeagueCreator(league.creatorUsername);
  const rows = sortRankingRows(
    toRankingRows(getLeagueRanking(members, predictions, games), league.members),
  );

  return (
    <div className={styles.page}>
      <MyLeaguesLink />
      <h1 className={styles.title}>{league.name}</h1>
      <div className={styles.grid}>
        <Card as="section" accent="var(--color-accent-gradient)">
          <h2 className={styles.sectionTitle}>Inviter des amis</h2>
          {isDemoLeague ? (
            <p className={styles.label}>Les invitations sont désactivées pour la ligue de démo.</p>
          ) : (
            <>
              <p className={styles.label}>Code d'invitation</p>
              <p className={styles.code}>{league.inviteCode}</p>
              <CopyLinkButton inviteCode={league.inviteCode} />
            </>
          )}
        </Card>
        <Card as="section">
          <h2 id="classement-ligue" className={styles.sectionTitle}>
            Classement{" "}
            <span className={styles.count}>{formatMemberCount(league.members.length)}</span>
          </h2>
          <LeagueRankingTable labelledBy="classement-ligue" rows={rows} currentUserId={userId} />
        </Card>
      </div>
    </div>
  );
}
