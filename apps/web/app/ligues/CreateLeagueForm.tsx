"use client";

import { useActionState, useEffect, useRef } from "react";

import { FormError } from "../components/FormError";
import { SubmitButton } from "../components/SubmitButton";
import { TextField } from "../components/TextField";
import { createLeagueAction, type CreateLeagueState } from "./actions";
import styles from "./LeagueForm.module.css";

const INITIAL_STATE: CreateLeagueState = { name: "" };

export function CreateLeagueForm() {
  const [state, formAction] = useActionState(createLeagueAction, INITIAL_STATE);
  const formRef = useRef<HTMLFormElement>(null);

  // Dépend de state, pas du message : deux erreurs identiques de suite redonnent le focus.
  // Après le rendu, pour que le message relié au champ existe quand le focus y arrive.
  useEffect(() => {
    if (state.nameError === undefined) {
      return;
    }
    const input = formRef.current?.elements.namedItem("name");
    if (input instanceof HTMLInputElement) {
      input.focus();
    }
  }, [state]);

  return (
    <form ref={formRef} action={formAction} className={styles.form}>
      <FormError message={state.formError} />
      <TextField
        label="Nom de la ligue"
        name="name"
        autoComplete="off"
        required
        error={state.nameError}
        defaultValue={state.name}
      />
      <SubmitButton pendingLabel="Création…">Créer la ligue</SubmitButton>
    </form>
  );
}
