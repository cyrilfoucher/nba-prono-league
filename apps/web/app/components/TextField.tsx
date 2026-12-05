import type { HTMLInputAutoCompleteAttribute } from "react";

import styles from "./TextField.module.css";

interface TextFieldProps {
  label: string;
  name: string;
  type?: "text" | "email" | "password" | "date";
  autoComplete: HTMLInputAutoCompleteAttribute;
  required?: boolean;
  // Aide affichée sous le champ, toujours lue par les lecteurs d'écran.
  hint?: string;
  error?: string;
  defaultValue?: string;
}

export function TextField({
  label,
  name,
  type = "text",
  autoComplete,
  required = false,
  hint,
  error,
  defaultValue,
}: TextFieldProps) {
  const inputId = `field-${name}`;
  const hintId = `${inputId}-hint`;
  const errorId = `${inputId}-error`;
  const describedBy = [hint && hintId, error && errorId].filter(Boolean).join(" ");

  return (
    <div className={styles.field}>
      <label htmlFor={inputId} className={styles.label}>
        {label}
      </label>
      <input
        id={inputId}
        name={name}
        type={type}
        autoComplete={autoComplete}
        required={required}
        defaultValue={defaultValue}
        className={styles.input}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
      />
      {hint && (
        <p id={hintId} className={styles.hint}>
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className={styles.error}>
          {error}
        </p>
      )}
    </div>
  );
}
