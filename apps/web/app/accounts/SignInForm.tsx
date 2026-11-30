"use client";

import Link from "next/link";
import { useActionState } from "react";

import { FormError } from "../components/FormError";
import { SubmitButton } from "../components/SubmitButton";
import { TextField } from "../components/TextField";
import { signIn, type SignInState } from "./actions";
import styles from "./AccountForm.module.css";
import { NEXT_PATH_PARAM, withNextPath } from "./redirect";

const INITIAL_STATE: SignInState = { identifier: "" };

interface SignInFormProps {
  // Page à rouvrir après le succès, déjà vérifiée par getSafeRedirectPath.
  nextPath: string;
}

export function SignInForm({ nextPath }: SignInFormProps) {
  const [state, formAction] = useActionState(signIn, INITIAL_STATE);

  return (
    <form action={formAction} className={styles.form}>
      <FormError message={state.formError} />
      <input type="hidden" name={NEXT_PATH_PARAM} value={nextPath} />
      <TextField
        label="Pseudo ou e-mail"
        name="identifier"
        autoComplete="username"
        required
        defaultValue={state.identifier}
      />
      <TextField
        label="Mot de passe"
        name="password"
        type="password"
        autoComplete="current-password"
        required
      />
      <SubmitButton pendingLabel="Connexion…">Se connecter</SubmitButton>
      <p className={styles.switch}>
        Pas encore de compte ?{" "}
        <Link href={withNextPath("/inscription", nextPath)} className={styles.link}>
          S'inscrire
        </Link>
      </p>
    </form>
  );
}
