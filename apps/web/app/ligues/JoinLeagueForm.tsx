"use client";

import { INVITE_CODE_LENGTH, type JoinLeagueInput } from "@repo/core";
import { useActionState, useEffect, useRef } from "react";

import { FormError } from "../components/FormError";
import { SubmitButton } from "../components/SubmitButton";
import { TextField } from "../components/TextField";
import { findLeagueToJoinAction, joinLeagueAction, type JoinLeagueState } from "./actions";
import { JoinErrorMessage } from "./JoinErrorMessage";
import styles from "./LeagueForm.module.css";

interface JoinLeagueFormProps {
  // Invitation déjà trouvée (page de confirmation) : seul le bouton est affiché.
  invitation?: JoinLeagueInput;
  // Code venu d'un ancien lien d'invitation, pour préremplir le champ.
  initialCode?: string;
}

export function JoinLeagueForm({ invitation, initialCode }: JoinLeagueFormProps) {
  const [state, formAction] = useActionState(
    invitation === undefined ? findLeagueToJoinAction : joinLeagueAction,
    {
      creatorUsername: invitation?.creatorUsername ?? "",
      code: invitation?.code ?? initialCode ?? "",
    } satisfies JoinLeagueState,
  );
  const formRef = useRef<HTMLFormElement>(null);

  // Comme pour la création : le focus va sur le premier champ en erreur, qui annonce son
  // message. Dépend de state pour qu'une même erreur deux fois de suite redonne le focus.
  useEffect(() => {
    const fieldName =
      state.creatorUsernameError !== undefined
        ? "creatorUsername"
        : state.codeError !== undefined
          ? "code"
          : undefined;
    if (fieldName === undefined) {
      return;
    }
    const input = formRef.current?.elements.namedItem(fieldName);
    if (input instanceof HTMLInputElement) {
      input.focus();
    }
  }, [state]);

  return (
    <form ref={formRef} action={formAction} className={styles.form}>
      <FormError message={state.formError} />
      <FormError message={state.tooManyAttemptsMessage} />
      <JoinErrorMessage error={state.error} memberLeagueId={state.memberLeagueId} />
      {invitation === undefined ? (
        <>
          <p className={styles.intro}>
            Le pseudo du créateur et le code se trouvent dans l'invitation reçue.
          </p>
          <TextField
            label="Pseudo du créateur"
            name="creatorUsername"
            autoComplete="off"
            required
            error={state.creatorUsernameError}
            defaultValue={state.creatorUsername}
          />
          <TextField
            label="Code d'invitation"
            name="code"
            autoComplete="off"
            required
            hint={`${String(INVITE_CODE_LENGTH)} caractères, majuscules ou minuscules`}
            error={state.codeError}
            defaultValue={state.code}
          />
        </>
      ) : (
        <>
          <input type="hidden" name="creatorUsername" value={invitation.creatorUsername} />
          <input type="hidden" name="code" value={invitation.code} />
        </>
      )}
      <SubmitButton pendingLabel={invitation === undefined ? "Recherche…" : "Adhésion…"}>
        {invitation === undefined ? "Trouver la ligue" : "Rejoindre la ligue"}
      </SubmitButton>
    </form>
  );
}
