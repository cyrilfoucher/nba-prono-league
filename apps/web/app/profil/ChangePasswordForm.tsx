"use client";

import { signUpSchema } from "@repo/core";
import { useActionState, useEffect, useRef, useState, type FormEvent } from "react";

import {
  CHANGE_PASSWORD_FIELDS,
  getChangePasswordFieldErrors,
  hasErrors,
  readChangePasswordValues,
  type ChangePasswordFieldErrors,
} from "../accounts/form-data";
import { DisabledButton } from "../components/DisabledButton";
import { FormError } from "../components/FormError";
import { SubmitButton } from "../components/SubmitButton";
import { TextField } from "../components/TextField";
import { changePassword, type ChangePasswordState } from "./actions";
import { PASSWORD_CHANGED_MESSAGE } from "./password-changed";
import styles from "./ProfileForm.module.css";

const INITIAL_STATE: ChangePasswordState = { fieldErrors: {} };

const passwordMinLength = signUpSchema.shape.password.minLength;
const passwordHint =
  passwordMinLength === null ? undefined : `${passwordMinLength} caractères minimum`;

interface ChangePasswordFormProps {
  passwordChanged: boolean;
  // Présent quand le compte ne peut pas changer de mot de passe : seul le bouton désactivé
  // et cette raison sont affichés.
  disabledReason?: string;
}

export function ChangePasswordForm({ passwordChanged, disabledReason }: ChangePasswordFormProps) {
  const [state, formAction] = useActionState(changePassword, INITIAL_STATE);
  const [clientErrors, setClientErrors] = useState<ChangePasswordFieldErrors>({});
  const formRef = useRef<HTMLFormElement>(null);

  // Après le rendu, pour que le message relié au champ existe quand le focus y arrive.
  useEffect(() => {
    const errors = hasErrors(clientErrors) ? clientErrors : state.fieldErrors;
    const firstInvalid = CHANGE_PASSWORD_FIELDS.find((field) => errors[field] !== undefined);
    if (firstInvalid === undefined) {
      return;
    }
    const input = formRef.current?.elements.namedItem(firstInvalid);
    if (input instanceof HTMLInputElement) {
      input.focus();
    }
  }, [clientErrors, state]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    const errors = getChangePasswordFieldErrors(
      readChangePasswordValues(new FormData(event.currentTarget)),
    );
    setClientErrors(errors);
    if (hasErrors(errors)) {
      event.preventDefault();
    }
  }

  if (disabledReason !== undefined) {
    return (
      <div className={styles.form}>
        <DisabledButton
          reason={disabledReason}
          reasonId="change-password-disabled-reason"
          className={styles.submit}
        >
          Changer le mot de passe
        </DisabledButton>
      </div>
    );
  }

  const showClientErrors = hasErrors(clientErrors);
  const fieldErrors = showClientErrors ? clientErrors : state.fieldErrors;
  // Toute réponse de l'action remplace l'état initial : le message disparaît dès un nouvel envoi.
  const showSuccess = passwordChanged && state === INITIAL_STATE && !showClientErrors;

  return (
    <form
      ref={formRef}
      action={formAction}
      onSubmit={handleSubmit}
      noValidate
      className={styles.form}
    >
      <FormError message={showClientErrors ? undefined : state.formError} />
      {/* Toujours présent : un lecteur d'écran n'annonce que les changements d'une zone existante. */}
      <p role="status" className={styles.success}>
        {showSuccess ? PASSWORD_CHANGED_MESSAGE : undefined}
      </p>
      <TextField
        label="Mot de passe actuel"
        name="currentPassword"
        type="password"
        autoComplete="current-password"
        required
        error={fieldErrors.currentPassword}
      />
      <TextField
        label="Nouveau mot de passe"
        name="newPassword"
        type="password"
        autoComplete="new-password"
        required
        hint={passwordHint}
        error={fieldErrors.newPassword}
      />
      <TextField
        label="Confirmation du nouveau mot de passe"
        name="confirmation"
        type="password"
        autoComplete="new-password"
        required
        error={fieldErrors.confirmation}
      />
      <SubmitButton pendingLabel="Modification…" className={styles.submit}>
        Changer le mot de passe
      </SubmitButton>
    </form>
  );
}
