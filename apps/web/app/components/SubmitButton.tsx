"use client";

import type { MouseEvent, ReactNode } from "react";
import { useFormStatus } from "react-dom";

import { Button, type ButtonVariant } from "./Button";
import { classNames } from "./class-names";
import styles from "./SubmitButton.module.css";

interface SubmitButtonProps {
  children: ReactNode;
  // Texte affiché pendant l'envoi du formulaire.
  pendingLabel: string;
  variant?: ButtonVariant;
  className?: string;
}

// aria-disabled plutôt que disabled : un bouton désactivé perd le focus clavier.
export function SubmitButton({
  children,
  pendingLabel,
  variant = "primary",
  className,
}: SubmitButtonProps) {
  const { pending } = useFormStatus();

  // Entrée dans un champ déclenche aussi un clic sur ce bouton : la garde couvre les deux.
  function preventDoubleSubmit(event: MouseEvent<HTMLButtonElement>) {
    if (pending) {
      event.preventDefault();
    }
  }

  return (
    <Button
      type="submit"
      variant={variant}
      aria-disabled={pending}
      onClick={preventDoubleSubmit}
      className={classNames(pending && styles.pending, className)}
    >
      {pending ? pendingLabel : children}
    </Button>
  );
}
