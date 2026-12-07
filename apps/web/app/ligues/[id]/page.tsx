import {
  getBetLosers,
  getBetStatus,
  getCurrentParisDay,
  getLeagueRanking,
  getProvisionalBetLosers,
  type BetStatus,
} from "@repo/core";
import {
  getBetRanking,
  getBetsOfLeague,
  getFinalPredictionsOfUsers,
  getLeagueForMember,
  prisma,
  type BetView,
  type LeagueDetail,
  type LeagueMemberView,
} from "@repo/db";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { cache } from "react";

import { requireCurrentUser, type CurrentUser } from "../../accounts/session";
import { isDemoLeagueCreator } from "../../demo/accounts";
import { NOT_FOUND_TITLE } from "../../not-found-title";
import { Card } from "../../components/Card";
import { MyLeaguesLink } from "../MyLeaguesLink";
import { formatMemberCount } from "../format";
import { betRankingRowHref, memberPredictionsHref } from "../member-predictions-href";
import type { CurrentBetData, PastBetData } from "./bet-data";
import { BetSection } from "./BetSection";
import { InviteDetails } from "./InviteDetails";
import { LeagueRankingTable } from "./LeagueRankingTable";
import styles from "./page.module.css";
import { getRowUsernames, sortRankingRows, toRankingRows, type RankingRow } from "./ranking-rows";

interface LeaguePageProps {
  params: Promise<{ id: string }>;
}

// cache() : generateMetadata et la page partagent la même lecture pendant un rendu.
const getLeague = cache(
  async (id: string): Promise<{ league: LeagueDetail | null; user: CurrentUser }> => {
    const user = await requireCurrentUser(`/ligues/${encodeURIComponent(id)}`);
    return { league: await getLeagueForMember(prisma, id, user.id), user };
  },
);

// Classement d'un pari en cours ou terminé, avec le pseudo de chaque participant.
// Pendant le pari, les perdants sont provisoires ; ils deviennent définitifs à la fin.
async function loadBetRanking(
  bet: BetView,
  status: BetStatus,
  userId: string,
  leagueMembers: LeagueMemberView[],
): Promise<{ rows: RankingRow[]; loserIds: string[] }> {
  if (status !== "en-cours" && status !== "termine") {
    return { rows: [], loserIds: [] };
  }
  const ranking = (await getBetRanking(prisma, bet.id, userId)) ?? [];
  // Les pseudos viennent des participants : un joueur parti de la ligue reste au classement.
  const participants = bet.participants.map((participant) => ({
    id: participant.id,
    username: participant.username,
    isCreator: leagueMembers.some((member) => member.id === participant.id && member.isCreator),
  }));
  return {
    rows: sortRankingRows(toRankingRows(ranking, participants)),
    loserIds: status === "termine" ? getBetLosers(ranking) : getProvisionalBetLosers(ranking),
  };
}

async function loadBets(
  leagueId: string,
  userId: string,
  leagueMembers: LeagueMemberView[],
): Promise<{ current: CurrentBetData | undefined; past: PastBetData[] }> {
  const today = getCurrentParisDay();
  // getBetsOfLeague renvoie les paris du plus récent au plus ancien.
  const bets = (await getBetsOfLeague(prisma, leagueId, userId)) ?? [];
  const withStatus = bets.map((bet) => ({
    bet,
    status: getBetStatus(bet.startDay, bet.endDay, bet.participants.length, today),
  }));
  const [latest, ...others] = withStatus;
  const [current, past] = await Promise.all([
    latest === undefined
      ? undefined
      : loadBetRanking(latest.bet, latest.status, userId, leagueMembers).then((ranking) => ({
          ...latest,
          ...ranking,
        })),
    Promise.all(
      others.map(async ({ bet, status }) => {
        const { rows, loserIds } = await loadBetRanking(bet, status, userId, leagueMembers);
        return { bet, status, loserNames: getRowUsernames(rows, loserIds) };
      }),
    ),
  ]);
  return { current, past };
}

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
  const { league, user } = await getLeague(id);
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
  const { current, past } = await loadBets(league.id, user.id, league.members);
  const isCreator = league.members.some((member) => member.id === user.id && member.isCreator);
  const memberIds = league.members.map((member) => member.id);

  return (
    <div className={styles.page}>
      <MyLeaguesLink />
      <h1 className={styles.title}>{league.name}</h1>
      <div className={styles.grid}>
        <Card as="section" accent="var(--color-accent-gradient)">
          <h2 className={styles.sectionTitle}>Inviter des amis</h2>
          <InviteDetails
            inviteCode={league.inviteCode}
            creatorUsername={league.creatorUsername}
            creatorDisplayName={league.creatorDisplayName}
            isDemoLeague={isDemoLeague}
          />
        </Card>
        <Card as="section">
          <h2 id="classement-ligue" className={styles.sectionTitle}>
            Classement{" "}
            <span className={styles.count}>{formatMemberCount(league.members.length)}</span>
          </h2>
          <LeagueRankingTable
            labelledBy="classement-ligue"
            rows={rows}
            currentUserId={user.id}
            rowHref={(row) => memberPredictionsHref({ leagueId: league.id, memberId: row.userId })}
          />
        </Card>
        <Card as="section" className={styles.wide} aria-labelledby="pari-ligue">
          <BetSection
            headingId="pari-ligue"
            leagueId={league.id}
            currentUserId={user.id}
            isCreator={isCreator}
            isDemo={user.isDemo}
            current={current}
            past={past}
            currentRowHref={
              current === undefined
                ? undefined
                : betRankingRowHref(league.id, current.bet.id, memberIds)
            }
          />
        </Card>
      </div>
    </div>
  );
}
