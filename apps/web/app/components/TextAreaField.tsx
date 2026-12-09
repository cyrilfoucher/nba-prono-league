import type { KeyboardEvent, RefObject } from "react";

import styles from "./TextAreaField.module.css";

interface TextAreaFieldProps {
  label: string;
  name: string;
  value: string;
  onChange: (value: string) => void;
  rows?: number;
  maxLength?: number;
  // Aide affichée sous le champ, toujours lue par les lecteurs d'écran.
  hint?: string;
  textareaRef?: RefObject<HTMLTextAreaElement | null>;
  onKeyDown?: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
}

// Champ multiligne contrôlé, dans le style de TextField.
export function TextAreaField({
  label,
  name,
  value,
  onChange,
  rows = 3,
  maxLength,
  hint,
  textareaRef,
  onKeyDown,
}: TextAreaFieldProps) {
  const textareaId = `field-${name}`;
  const hintId = `${textareaId}-hint`;

  return (
    <div className={styles.field}>
      <label htmlFor={textareaId} className={styles.label}>
        {label}
      </label>
      <textarea
        ref={textareaRef}
        id={textareaId}
        name={name}
        rows={rows}
        maxLength={maxLength}
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
        }}
        onKeyDown={onKeyDown}
        className={styles.textarea}
        aria-describedby={hint ? hintId : undefined}
      />
      {hint && (
        <p id={hintId} className={styles.hint}>
          {hint}
        </p>
      )}
    </div>
  );
}
