"use client";

import { useActionState, useEffect, useRef, useState, type FormEvent } from "react";

import { PASSWORD_REQUIRED_MESSAGE } from "../accounts/error-messages";
import { readText } from "../components/form-data";
import { Button } from "../components/Button";
import { FormError } from "../components/FormError";
import { SubmitButton } from "../components/SubmitButton";
import { TextField } from "../components/TextField";
import { deleteAccount, type DeleteAccountState } from "./actions";
import styles from "./ProfileForm.module.css";

const INITIAL_STATE: DeleteAccountState = {};

interface DeleteAccountConfirmationProps {
  onCancel: () => void;
}

export function DeleteAccountConfirmation({ onCancel }: DeleteAccountConfirmationProps) {
  const [state, formAction] = useActionState(deleteAccount, INITIAL_STATE);
  const [passwordError, setPasswordError] = useState<string>();
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    const input = formRef.current?.elements.namedItem("password");
    if (input instanceof HTMLInputElement) {
      input.focus();
    }
  }, [passwordError, state]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    if (readText(new FormData(event.currentTarget), "password") === "") {
      event.preventDefault();
      setPasswordError(PASSWORD_REQUIRED_MESSAGE);
      return;
    }
    setPasswordError(undefined);
  }

  return (
    <form
      ref={formRef}
      action={formAction}
      onSubmit={handleSubmit}
      noValidate
      className={styles.form}
      aria-labelledby="delete-account-title"
      aria-describedby="delete-account-consequences"
    >
      <h3 id="delete-account-title" className={styles.warningTitle}>
        Confirmer la suppression du compte
      </h3>
      <ul id="delete-account-consequences" className={styles.consequences}>
        <li>Tous les pronostics et toutes les adhésions aux ligues sont effacés.</li>
        <li>Les ligues créées avec ce compte sont conservées, sans créateur.</li>
        <li>Cette action est irréversible.</li>
      </ul>
      <FormError message={passwordError === undefined ? state.formError : undefined} />
      <TextField
        label="Mot de passe"
        name="password"
        type="password"
        autoComplete="current-password"
        required
        error={passwordError}
      />
      <div className={styles.actions}>
        <SubmitButton variant="danger" pendingLabel="Suppression…">
          Supprimer définitivement
        </SubmitButton>
        <Button variant="secondary" onClick={onCancel}>
          Annuler
        </Button>
      </div>
    </form>
  );
}
