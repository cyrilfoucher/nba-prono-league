import type { PredictionHistoryOptions } from "@repo/db";

import { Button } from "../components/Button";
import { classNames } from "../components/class-names";
import styles from "./HistoryPagination.module.css";
import { historyHref } from "./history-href";

interface HistoryPaginationProps {
  // query.page est la page affichée, déjà bornée par la base.
  query: PredictionHistoryOptions;
  pageCount: number;
}

export function HistoryPagination({ query, pageCount }: HistoryPaginationProps) {
  if (pageCount <= 1) {
    return null;
  }
  const { page } = query;
  return (
    <nav className={styles.pagination} aria-label="Pages de l’historique">
      <div className={styles.side}>
        {page > 1 && (
          <Button href={historyHref({ ...query, page: page - 1 })} variant="secondary" rel="prev">
            Précédent
          </Button>
        )}
      </div>
      <p className={styles.status}>
        Page {page} sur {pageCount}
      </p>
      <div className={classNames(styles.side, styles.end)}>
        {page < pageCount && (
          <Button href={historyHref({ ...query, page: page + 1 })} variant="secondary" rel="next">
            Suivant
          </Button>
        )}
      </div>
    </nav>
  );
}
