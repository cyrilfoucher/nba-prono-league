import { Button } from "../components/Button";
import { classNames } from "../components/class-names";
import styles from "./HistoryPagination.module.css";

interface HistoryPaginationProps {
  // Page affichée, déjà bornée par la base.
  page: number;
  pageCount: number;
  // Adresse d'une page de la liste : chaque page garde ses propres paramètres.
  pageHref: (page: number) => string;
  // Nom de la navigation pour les lecteurs d'écran.
  label?: string;
}

export function HistoryPagination({
  page,
  pageCount,
  pageHref,
  label = "Pages de l’historique",
}: HistoryPaginationProps) {
  if (pageCount <= 1) {
    return null;
  }
  return (
    <nav className={styles.pagination} aria-label={label}>
      <div className={styles.side}>
        {page > 1 && (
          <Button href={pageHref(page - 1)} variant="secondary" rel="prev">
            Précédent
          </Button>
        )}
      </div>
      <p className={styles.status}>
        Page {page} sur {pageCount}
      </p>
      <div className={classNames(styles.side, styles.end)}>
        {page < pageCount && (
          <Button href={pageHref(page + 1)} variant="secondary" rel="next">
            Suivant
          </Button>
        )}
      </div>
    </nav>
  );
}
