import type { ReactNode } from "react";

import { Card } from "../components/Card";
import styles from "./AccountPage.module.css";

interface AccountPageProps {
  title: string;
  children: ReactNode;
}

// Mise en page commune aux pages d'inscription et de connexion.
export function AccountPage({ title, children }: AccountPageProps) {
  return (
    <div className={styles.page}>
      <h1 className={styles.title}>{title}</h1>
      <Card accent="var(--color-accent-gradient)">{children}</Card>
    </div>
  );
}
