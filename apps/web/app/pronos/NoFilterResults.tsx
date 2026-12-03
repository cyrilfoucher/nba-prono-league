import { Button } from "../components/Button";
import styles from "./NoPredictions.module.css";

interface NoFilterResultsProps {
  // Même historique, sans filtre de résultat.
  clearFilterHref: string;
}

export function NoFilterResults({ clearFilterHref }: NoFilterResultsProps) {
  return (
    <div className={styles.empty}>
      <p className={styles.message}>Aucun prono pour ce filtre</p>
      <Button href={clearFilterHref} variant="secondary">
        Voir tous les pronos
      </Button>
    </div>
  );
}
