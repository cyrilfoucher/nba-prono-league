import { Card } from "../components/Card";
import { DemoSignInButton } from "./DemoSignInButton";
import styles from "./DemoInvite.module.css";

// Présentation courte pour un visiteur non connecté, avec l'accès à la démo.
export function DemoInvite() {
  return (
    <Card as="section" accent="var(--color-accent-gradient)" aria-labelledby="demo-invite-title">
      <div className={styles.invite}>
        <div className={styles.content}>
          <h2 id="demo-invite-title" className={styles.title}>
            Pronostics NBA entre amis
          </h2>
          <p className={styles.text}>
            Choisir le vainqueur de chaque match, marquer des points et se comparer dans des ligues
            privées. La démo ouvre un compte déjà membre d'une ligue, sans inscription.
          </p>
        </div>
        <DemoSignInButton />
      </div>
    </Card>
  );
}
