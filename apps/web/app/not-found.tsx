import type { Metadata } from "next";

import { Button } from "./components/Button";
import styles from "./error.module.css";
import { NOT_FOUND_TITLE } from "./not-found-title";

export const metadata: Metadata = {
  title: NOT_FOUND_TITLE,
};

// Même texte pour une page inexistante et une ligue réservée à ses membres : rien n'est révélé.
export default function NotFoundPage() {
  return (
    <div className={styles.error}>
      <h1 className={styles.title}>Page introuvable</h1>
      <p className={styles.message}>Cette page n'existe pas ou n'est pas accessible.</p>
      <Button href="/">Retour à l'accueil</Button>
    </div>
  );
}
