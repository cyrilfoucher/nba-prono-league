"use client";

import { BET_MAX_DAYS } from "@repo/core";
import { useActionState, useEffect, useRef } from "react";

import { FormError } from "../../components/FormError";
import { SubmitButton } from "../../components/SubmitButton";
import { TextField } from "../../components/TextField";
import { createBetAction, type CreateBetState } from "../bet-actions";
import styles from "../LeagueForm.module.css";

const INITIAL_STATE: CreateBetState = { stake: "", startDay: "", endDay: "" };

// Ordre des champs dans le formulaire : le focus va au premier champ en erreur.
const FIELDS = ["stake", "startDay", "endDay"] as const;

interface CreateBetFormProps {
  leagueId: string;
}

export function CreateBetForm({ leagueId }: CreateBetFormProps) {
  const [state, formAction] = useActionState(createBetAction, INITIAL_STATE);
  const formRef = useRef<HTMLFormElement>(null);

  // Dépend de state : deux erreurs identiques de suite redonnent le focus.
  useEffect(() => {
    const firstInvalid = FIELDS.find((field) => state.fieldErrors?.[field] !== undefined);
    if (firstInvalid === undefined) {
      return;
    }
    const input = formRef.current?.elements.namedItem(firstInvalid);
    if (input instanceof HTMLInputElement) {
      input.focus();
    }
  }, [state]);

  return (
    <form ref={formRef} action={formAction} className={styles.form}>
      <FormError message={state.formError} />
      <input type="hidden" name="leagueId" value={leagueId} />
      <TextField
        label="Enjeu"
        name="stake"
        autoComplete="off"
        required
        hint="Ce que le ou les derniers du classement devront offrir. Exemple : les pizzas."
        error={state.fieldErrors?.stake}
        defaultValue={state.stake}
      />
      <TextField
        label="Premier jour"
        name="startDay"
        type="date"
        autoComplete="off"
        required
        hint="Au plus tôt demain."
        error={state.fieldErrors?.startDay}
        defaultValue={state.startDay}
      />
      <TextField
        label="Dernier jour"
        name="endDay"
        type="date"
        autoComplete="off"
        required
        hint={`Un pari dure ${String(BET_MAX_DAYS)} jours au plus.`}
        error={state.fieldErrors?.endDay}
        defaultValue={state.endDay}
      />
      <SubmitButton pendingLabel="Lancement…">Lancer le pari</SubmitButton>
    </form>
  );
}
