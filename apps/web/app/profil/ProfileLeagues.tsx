import type { LeagueSummary } from "@repo/db";
import Link from "next/link";

import { CreatorBadge } from "../ligues/CreatorBadge";
import { formatMemberCount } from "../ligues/format";
import styles from "./ProfileLeagues.module.css";

interface ProfileLeaguesProps {
  leagues: LeagueSummary[];
}

export function ProfileLeagues({ leagues }: ProfileLeaguesProps) {
  if (leagues.length === 0) {
    return (
      <div className={styles.empty}>
        <p className={styles.details}>Aucune ligue pour l'instant</p>
        <Link href="/ligues" className={styles.emptyLink}>
          Créer ou rejoindre une ligue
        </Link>
      </div>
    );
  }
  return (
    <ul className={styles.list}>
      {leagues.map((league) => (
        <li key={league.id} className={styles.item}>
          <div className={styles.info}>
            <Link href={`/ligues/${league.id}`} className={styles.name}>
              {league.name}
            </Link>
            <p className={styles.details}>{formatMemberCount(league.memberCount)}</p>
          </div>
          {league.isCreator && <CreatorBadge />}
        </li>
      ))}
    </ul>
  );
}
