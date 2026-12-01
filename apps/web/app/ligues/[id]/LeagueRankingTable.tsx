import { classNames } from "../../components/class-names";
import { CreatorBadge } from "../CreatorBadge";
import styles from "./LeagueRankingTable.module.css";
import type { RankingRow } from "./ranking-rows";

interface LeagueRankingTableProps {
  // id du titre de la section, qui sert aussi de nom au tableau.
  labelledBy: string;
  rows: RankingRow[];
  currentUserId: string;
}

export function LeagueRankingTable({ labelledBy, rows, currentUserId }: LeagueRankingTableProps) {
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
            return (
              <tr
                key={row.userId}
                className={classNames(isCurrentUser && styles.currentUser)}
                aria-current={isCurrentUser ? "true" : undefined}
              >
                <td className={styles.number}>{row.rank}</td>
                <th scope="row" className={styles.player}>
                  <span className={styles.playerContent}>
                    <span className={styles.username}>{row.username}</span>
                    {isCurrentUser && <span className="visually-hidden"> (compte connecté)</span>}
                    {row.isCreator && <CreatorBadge />}
                  </span>
                </th>
                <td className={classNames(styles.number, styles.points)}>{row.points}</td>
                <td className={classNames(styles.number, styles.muted)}>{row.predictionCount}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className={styles.legend}>
        1 point par bon vainqueur. Seuls les matchs terminés, commencés après l’arrivée dans la
        ligue, comptent.
      </p>
    </>
  );
}
