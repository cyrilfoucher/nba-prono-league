"use client";

import { Button } from "./components/Button";
import styles from "./error.module.css";
import "./globals.css";

interface GlobalErrorProps {
  error: Error & { digest?: string };
  retry: () => void;
}

// Remplace le layout racine quand il plante : d'où les balises <html> et <body>.
export default function GlobalError({ retry }: GlobalErrorProps) {
  return (
    <html lang="fr">
      <body>
        <title>Erreur · PronoLeague</title>
        <main className={styles.page}>
          <div className={styles.error} role="alert">
            <h1 className={styles.title}>Le site ne peut pas être chargé</h1>
            <p className={styles.message}>
              Un problème est survenu de notre côté. Nouvel essai possible dans quelques instants.
            </p>
            <Button onClick={retry}>Réessayer</Button>
          </div>
        </main>
      </body>
    </html>
  );
}
