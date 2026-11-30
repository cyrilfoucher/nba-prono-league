import { Badge } from "../components/Badge";
import styles from "./CreatorBadge.module.css";

export function CreatorBadge() {
  return (
    <Badge
      label="Créateur"
      background="var(--color-accent-gradient)"
      color="var(--color-on-accent)"
      className={styles.badge}
    />
  );
}
