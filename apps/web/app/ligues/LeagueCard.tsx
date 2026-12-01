import type { LeagueSummary } from "@repo/db";
import Link from "next/link";

import { Card } from "../components/Card";
import { CreatorBadge } from "./CreatorBadge";
import { formatMemberCount } from "./format";
import styles from "./LeagueCard.module.css";

interface LeagueCardProps {
  league: LeagueSummary;
}

export function LeagueCard({ league }: LeagueCardProps) {
  return (
    <Card as="li" accent="var(--color-accent-gradient)" className={styles.card}>
      <div className={styles.header}>
        <h2 className={styles.name}>
          <Link href={`/ligues/${league.id}`} className={styles.link}>
            {league.name}
          </Link>
        </h2>
        {league.isCreator && <CreatorBadge />}
      </div>
      <p className={styles.members}>{formatMemberCount(league.memberCount)}</p>
    </Card>
  );
}
