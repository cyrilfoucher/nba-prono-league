"use client";

import { useActionState } from "react";

import { signInDemo, type DemoSignInState } from "../accounts/actions";
import { FormError } from "../components/FormError";
import { SubmitButton } from "../components/SubmitButton";
import styles from "./DemoSignInButton.module.css";

const INITIAL_STATE: DemoSignInState = {};

// Aucun identifiant ici : signInDemo lit le compte et le mot de passe sur le serveur.
export function DemoSignInButton() {
  const [state, formAction, isPending] = useActionState(signInDemo, INITIAL_STATE);

  return (
    <form action={formAction} className={styles.form}>
      <FormError message={state.formError} />
      <SubmitButton variant="secondary" pendingLabel="Ouverture de la démo…">
        Essayer la démo
      </SubmitButton>
      {/* Toujours présent : un lecteur d'écran n'annonce que les changements d'une zone existante. */}
      <p role="status" className="visually-hidden">
        {isPending ? "Connexion au compte de démo en cours" : ""}
      </p>
    </form>
  );
}
