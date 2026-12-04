"use client";

import { INVITE_CODE_LENGTH } from "@repo/core";
import { useActionState } from "react";

import { FormError } from "../components/FormError";
import { SubmitButton } from "../components/SubmitButton";
import { TextField } from "../components/TextField";
import { joinLeagueAction, type JoinLeagueState } from "./actions";
import { JoinErrorMessage } from "./JoinErrorMessage";
import styles from "./LeagueForm.module.css";

interface JoinLeagueFormProps {
  // Code déjà connu (lien d'invitation) : seul le bouton est affiché.
  inviteCode?: string;
}

export function JoinLeagueForm({ inviteCode }: JoinLeagueFormProps) {
  const [state, formAction] = useActionState(joinLeagueAction, {
    code: inviteCode ?? "",
  } satisfies JoinLeagueState);

  return (
    <form action={formAction} className={styles.form}>
      <FormError message={state.formError} />
      <FormError message={state.tooManyAttemptsMessage} />
      <JoinErrorMessage error={state.error} memberLeagueId={state.memberLeagueId} />
      {inviteCode === undefined ? (
        <TextField
          label="Code d'invitation"
          name="code"
          autoComplete="off"
          required
          hint={`${String(INVITE_CODE_LENGTH)} caractères, majuscules ou minuscules`}
          defaultValue={state.code}
        />
      ) : (
        <input type="hidden" name="code" value={inviteCode} />
      )}
      <SubmitButton pendingLabel="Adhésion…">Rejoindre la ligue</SubmitButton>
    </form>
  );
}
