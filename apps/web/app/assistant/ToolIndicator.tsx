import styles from "./ToolIndicator.module.css";

interface ToolIndicatorProps {
  // null : rien à afficher, la région reste en place pour être annoncée au prochain libellé.
  label: string | null;
}

export function ToolIndicator({ label }: ToolIndicatorProps) {
  return (
    <p role="status" className={styles.indicator}>
      {label !== null && (
        <>
          <span className={styles.dots} aria-hidden>
            <span />
            <span />
            <span />
          </span>
          {label}
        </>
      )}
    </p>
  );
}
