import { Badge } from "../../components/Badge";
import styles from "./LoserBadge.module.css";

interface LoserBadgeProps {
  // Pari en cours : le joueur est dernier pour l'instant, rien n'est encore joué.
  provisional?: boolean;
}

export function LoserBadge({ provisional = false }: LoserBadgeProps) {
  if (provisional) {
    return (
      <Badge
        label="Perdant provisoire"
        background="transparent"
        color="var(--color-loss)"
        borderColor="var(--color-loss)"
        className={styles.badge}
      />
    );
  }
  return (
    <Badge
      label="Perdant"
      background="var(--color-loss)"
      color="var(--color-on-danger)"
      className={styles.badge}
    />
  );
}
