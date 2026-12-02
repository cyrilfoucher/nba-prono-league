import { Button } from "../components/Button";
import styles from "./NoPredictions.module.css";

export function NoPredictions() {
  return (
    <div className={styles.empty}>
      <p className={styles.message}>Aucun pronostic pour l'instant</p>
      <Button href="/">Voir les matchs</Button>
    </div>
  );
}
