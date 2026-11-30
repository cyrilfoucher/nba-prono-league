import { getLeagueForMember, prisma, type LeagueDetail } from "@repo/db";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { cache } from "react";

import { requireCurrentUser } from "../../accounts/session";
import { NOT_FOUND_TITLE } from "../../not-found-title";
import { Card } from "../../components/Card";
import { CopyLinkButton } from "../CopyLinkButton";
import { CreatorBadge } from "../CreatorBadge";
import { formatMemberCount } from "../format";
import styles from "./page.module.css";

interface LeaguePageProps {
  params: Promise<{ id: string }>;
}

// cache() : generateMetadata et la page partagent la même lecture pendant un rendu.
const getLeague = cache(async (id: string): Promise<LeagueDetail | null> => {
  const user = await requireCurrentUser(`/ligues/${encodeURIComponent(id)}`);
  return getLeagueForMember(prisma, id, user.id);
});

// Même titre que la 404 pour une ligue introuvable ou un non-membre : rien n'est révélé.
export async function generateMetadata({ params }: LeaguePageProps): Promise<Metadata> {
  await connection();
  const { id } = await params;
  const league = await getLeague(id);
  return { title: league === null ? NOT_FOUND_TITLE : `${league.name} · PronoLeague` };
}

export default async function LeaguePage({ params }: LeaguePageProps) {
  await connection();
  const { id } = await params;
  const league = await getLeague(id);
  if (league === null) {
    notFound();
  }

  return (
    <div className={styles.page}>
      <Link href="/ligues" className={styles.back}>
        <span aria-hidden="true">← </span>
        Mes ligues
      </Link>
      <h1 className={styles.title}>{league.name}</h1>
      <div className={styles.grid}>
        <Card as="section" accent="var(--color-accent-gradient)">
          <h2 className={styles.sectionTitle}>Inviter des amis</h2>
          <p className={styles.label}>Code d'invitation</p>
          <p className={styles.code}>{league.inviteCode}</p>
          <CopyLinkButton inviteCode={league.inviteCode} />
        </Card>
        <Card as="section">
          <h2 className={styles.sectionTitle}>
            Membres <span className={styles.count}>{formatMemberCount(league.members.length)}</span>
          </h2>
          <ul className={styles.members}>
            {league.members.map((member) => (
              <li key={member.id} className={styles.member}>
                <span className={styles.username}>{member.username}</span>
                {member.isCreator && <CreatorBadge />}
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
