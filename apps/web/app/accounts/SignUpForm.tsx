"use client";

import { signUpSchema } from "@repo/core";
import Link from "next/link";
import { useActionState, useEffect, useRef, useState, type FormEvent } from "react";

import { FormError } from "../components/FormError";
import { SubmitButton } from "../components/SubmitButton";
import { TextField } from "../components/TextField";
import { signUp, type SignUpState } from "./actions";
import styles from "./AccountForm.module.css";
import {
  getSignUpFieldErrors,
  hasErrors,
  readSignUpValues,
  SIGN_UP_FIELDS,
  type SignUpFieldErrors,
} from "./form-data";
import { NEXT_PATH_PARAM, withNextPath } from "./redirect";

const INITIAL_STATE: SignUpState = { values: { username: "", email: "" }, fieldErrors: {} };

// La longueur vient de signUpSchema (@repo/core) : aucun nombre recopié ici.
const passwordMinLength = signUpSchema.shape.password.minLength;
const passwordHint =
  passwordMinLength === null ? undefined : `${passwordMinLength} caractères minimum`;

interface SignUpFormProps {
  // Page à rouvrir après le succès, déjà vérifiée par getSafeRedirectPath.
  nextPath: string;
}

export function SignUpForm({ nextPath }: SignUpFormProps) {
  const [state, formAction] = useActionState(signUp, INITIAL_STATE);
  const [clientErrors, setClientErrors] = useState<SignUpFieldErrors>({});
  const formRef = useRef<HTMLFormElement>(null);

  // Après le rendu, pour que le message relié au champ existe quand le focus y arrive.
  useEffect(() => {
    const firstInvalid = SIGN_UP_FIELDS.find((field) => clientErrors[field] !== undefined);
    if (firstInvalid === undefined) {
      return;
    }
    const input = formRef.current?.elements.namedItem(firstInvalid);
    if (input instanceof HTMLInputElement) {
      input.focus();
    }
  }, [clientErrors]);

  // Vérifie le formulaire avant l'envoi : une erreur s'affiche sans aller-retour serveur.
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    const errors = getSignUpFieldErrors(readSignUpValues(new FormData(event.currentTarget)));
    setClientErrors(errors);
    if (hasErrors(errors)) {
      event.preventDefault();
    }
  }

  const showClientErrors = hasErrors(clientErrors);
  const fieldErrors = showClientErrors ? clientErrors : state.fieldErrors;

  return (
    <form
      ref={formRef}
      action={formAction}
      onSubmit={handleSubmit}
      noValidate
      className={styles.form}
    >
      <FormError message={showClientErrors ? undefined : state.formError} />
      <input type="hidden" name={NEXT_PATH_PARAM} value={nextPath} />
      <TextField
        label="Pseudo"
        name="username"
        autoComplete="username"
        required
        error={fieldErrors.username}
        defaultValue={state.values.username}
      />
      <TextField
        label="E-mail"
        name="email"
        type="email"
        autoComplete="email"
        required
        error={fieldErrors.email}
        defaultValue={state.values.email}
      />
      <TextField
        label="Mot de passe"
        name="password"
        type="password"
        autoComplete="new-password"
        required
        hint={passwordHint}
        error={fieldErrors.password}
      />
      <SubmitButton pendingLabel="Inscription…">S'inscrire</SubmitButton>
      <p className={styles.switch}>
        Déjà un compte ?{" "}
        <Link href={withNextPath("/connexion", nextPath)} className={styles.link}>
          Se connecter
        </Link>
      </p>
    </form>
  );
}
