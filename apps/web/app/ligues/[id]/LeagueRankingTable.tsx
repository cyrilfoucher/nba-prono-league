import Link from "next/link";

import { classNames } from "../../components/class-names";
import { CreatorBadge } from "../CreatorBadge";
import { LoserBadge } from "./LoserBadge";
import styles from "./LeagueRankingTable.module.css";
import type { RankingRow } from "./ranking-rows";

// Adresse de la page des pronos d'un joueur, ou undefined pour une ligne sans lien.
export type RankingRowHref = (row: RankingRow) => string | undefined;

interface LeagueRankingTableProps {
  // id du titre de la section, qui sert aussi de nom au tableau.
  labelledBy: string;
  rows: RankingRow[];
  currentUserId: string;
  // Texte sous le tableau : par défaut, la règle du classement de la ligue.
  legend?: string;
  // Joueurs marqués « Perdant » (classement final d'un pari).
  loserIds?: readonly string[];
  // Badge « Perdant provisoire » à la place de « Perdant » (pari en cours).
  provisionalLosers?: boolean;
  // Lien de chaque ligne vers les pronos du joueur. Sans cette prop, aucune ligne n'a de lien.
  rowHref?: RankingRowHref;
}

const LEAGUE_LEGEND =
  "1 point par bon vainqueur. Seuls les matchs terminés, commencés après l’arrivée dans la ligue, comptent.";

export function LeagueRankingTable({
  labelledBy,
  rows,
  currentUserId,
  legend = LEAGUE_LEGEND,
  loserIds = [],
  provisionalLosers = false,
  rowHref,
}: LeagueRankingTableProps) {
  return (
    <>
      <table className={styles.table} aria-labelledby={labelledBy}>
        <thead>
          <tr>
            <th scope="col" className={styles.number}>
              Rang
            </th>
            <th scope="col" className={styles.player}>
              Joueur
            </th>
            <th scope="col" className={styles.number}>
              Points
            </th>
            <th scope="col" className={styles.number}>
              <span title="Pronostics comptés" aria-hidden="true">
                Pronos
              </span>
              <span className="visually-hidden">Pronostics comptés</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const isCurrentUser = row.userId === currentUserId;
            const href = rowHref?.(row);
            const username = <span className={styles.username}>{row.username}</span>;
            return (
              <tr
                key={row.userId}
                className={classNames(isCurrentUser && styles.currentUser)}
                aria-current={isCurrentUser ? "true" : undefined}
              >
                <td className={styles.number}>{row.rank}</td>
                <th scope="row" className={styles.player}>
                  <span className={styles.playerContent}>
                    {href === undefined ? (
                      username
                    ) : (
                      <Link href={href} className={styles.memberLink}>
                        <span className="visually-hidden">Voir les pronos de </span>
                        {username}
                      </Link>
                    )}
                    {isCurrentUser && <span className="visually-hidden"> (compte connecté)</span>}
                    {row.isCreator && <CreatorBadge />}
                    {loserIds.includes(row.userId) && (
                      <LoserBadge provisional={provisionalLosers} />
                    )}
                  </span>
                </th>
                <td className={classNames(styles.number, styles.points)}>{row.points}</td>
                <td className={classNames(styles.number, styles.muted)}>{row.predictionCount}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className={styles.legend}>{legend}</p>
    </>
  );
}
