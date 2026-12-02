import type { RankingEntry } from "@repo/core";
import Link from "next/link";

import { formatMemberCount } from "../ligues/format";
import { formatPoints, formatRank } from "./format";
import styles from "./LeaguePositions.module.css";

export interface LeaguePosition {
  id: string;
  name: string;
  memberCount: number;
  entry: RankingEntry;
}

interface LeaguePositionsProps {
  positions: LeaguePosition[];
}

export function LeaguePositions({ positions }: LeaguePositionsProps) {
  if (positions.length === 0) {
    return (
      <div className={styles.empty}>
        <p className={styles.emptyText}>Aucune ligue pour l'instant</p>
        <Link href="/ligues" className={styles.emptyLink}>
          Créer ou rejoindre une ligue
        </Link>
      </div>
    );
  }
  return (
    <ul className={styles.list}>
      {positions.map(({ id, name, memberCount, entry }) => (
        <li key={id} className={styles.item}>
          <div className={styles.info}>
            <Link href={`/ligues/${id}`} className={styles.name}>
              {name}
            </Link>
            <p className={styles.details}>
              {formatMemberCount(memberCount)} · {formatPoints(entry.points)}
            </p>
          </div>
          <p className={styles.rank}>
            <span className="visually-hidden">Position : </span>
            {formatRank(entry.rank, entry.isTied)}
          </p>
        </li>
      ))}
    </ul>
  );
}
