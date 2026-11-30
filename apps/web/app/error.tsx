"use client";

import { Button } from "./components/Button";
import styles from "./error.module.css";

interface ErrorPageProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function ErrorPage({ reset }: ErrorPageProps) {
  return (
    <div className={styles.error} role="alert">
      <h1 className={styles.title}>Cette page ne peut pas être chargée</h1>
      <p className={styles.message}>
        Un problème est survenu de notre côté. Nouvel essai possible dans quelques instants.
      </p>
      <Button onClick={reset}>Réessayer</Button>
    </div>
  );
}
