import Link from "next/link";

import { Button } from "./Button";
import { classNames } from "./class-names";
import styles from "./EmptyState.module.css";

interface EmptyStateAction {
  href: string;
  label: string;
  // Utilisé seulement par la grande forme.
  variant?: "primary" | "secondary";
}

interface EmptyStateProps {
  message: string;
  description?: string;
  action?: EmptyStateAction;
  compact?: boolean;
}

export function EmptyState({ message, description, action, compact = false }: EmptyStateProps) {
  if (compact) {
    return (
      <div className={styles.compact}>
        <p className={styles.compactText}>{message}</p>
        {action !== undefined && (
          <Link href={action.href} className={styles.compactLink}>
            {action.label}
          </Link>
        )}
      </div>
    );
  }

  return (
    <div className={styles.empty}>
      <div className={styles.text}>
        <p className={classNames(styles.message, description !== undefined && styles.title)}>
          {message}
        </p>
        {description !== undefined && <p className={styles.description}>{description}</p>}
      </div>
      {action !== undefined && (
        <Button href={action.href} variant={action.variant ?? "secondary"}>
          {action.label}
        </Button>
      )}
    </div>
  );
}
