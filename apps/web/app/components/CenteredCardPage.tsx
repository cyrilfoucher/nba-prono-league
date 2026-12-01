import type { ReactNode } from "react";

import { Card } from "./Card";
import styles from "./CenteredCardPage.module.css";

interface CenteredCardPageProps {
  title: string;
  backLink?: ReactNode;
  children: ReactNode;
}

// Mise en page étroite autour d'une carte : comptes, création et adhésion aux ligues.
export function CenteredCardPage({ title, backLink, children }: CenteredCardPageProps) {
  return (
    <div className={styles.page}>
      {backLink}
      <h1 className={styles.title}>{title}</h1>
      <Card accent="var(--color-accent-gradient)">{children}</Card>
    </div>
  );
}
