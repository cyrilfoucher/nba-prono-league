import type { ReactNode } from "react";

import { Button, type ButtonVariant } from "./Button";
import styles from "./DisabledButton.module.css";

interface DisabledButtonProps {
  children: ReactNode;
  // Raison du blocage, affichée sous le bouton et lue avec lui par les lecteurs d'écran.
  reason: string;
  // Doit être unique dans la page : relie le bouton à sa raison.
  reasonId: string;
  variant?: ButtonVariant;
  className?: string;
}

export function DisabledButton({
  children,
  reason,
  reasonId,
  variant = "primary",
  className,
}: DisabledButtonProps) {
  return (
    <div className={styles.wrapper}>
      <Button disabled aria-describedby={reasonId} variant={variant} className={className}>
        {children}
      </Button>
      <p id={reasonId} className={styles.reason}>
        {reason}
      </p>
    </div>
  );
}
