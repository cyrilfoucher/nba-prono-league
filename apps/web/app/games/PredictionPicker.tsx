"use client";

import type { GameSide, Team } from "@repo/core";
import { useActionState, useId, type MouseEvent } from "react";

import { ChoiceButton } from "../components/ChoiceButton";
import { classNames } from "../components/class-names";
import { FormError } from "../components/FormError";
import { savePredictionAction, type PredictionState } from "./actions";
import { getPredictionErrorMessage } from "./error-messages";
import styles from "./PredictionPicker.module.css";

export type PickerTeam = Pick<Team, "name" | "abbreviation">;

interface PredictionPickerProps {
  gameId: number;
  homeTeam: PickerTeam;
  visitorTeam: PickerTeam;
  pick: GameSide | null;
  isOpen: boolean;
  // Page à rafraîchir après l'envoi, et à rouvrir après une connexion.
  path: string;
  // Présent seulement pour un visiteur : les choix mènent alors à la connexion.
  signInHref?: string;
}

const INITIAL_STATE: PredictionState = {};

// L'abréviation visible fait partie du nom accessible, pour la commande vocale.
function choiceLabel(team: PickerTeam): string {
  return `Pronostiquer la victoire de ${team.name} (${team.abbreviation})`;
}

function signInLabel(team: PickerTeam): string {
  return `Se connecter pour pronostiquer la victoire de ${team.name} (${team.abbreviation})`;
}

export function PredictionPicker({
  gameId,
  homeTeam,
  visitorTeam,
  pick,
  isOpen,
  path,
  signInHref,
}: PredictionPickerProps) {
  const [state, formAction, isPending] = useActionState(savePredictionAction, INITIAL_STATE);
  const labelId = useId();
  const choices = [
    { side: "home", team: homeTeam },
    { side: "visitor", team: visitorTeam },
  ] satisfies { side: GameSide; team: PickerTeam }[];

  const label = (
    <p id={labelId} className={styles.label}>
      {isOpen ? "Choisir le vainqueur" : "Vainqueur pronostiqué"}
    </p>
  );

  if (signInHref !== undefined) {
    return (
      <div className={styles.picker}>
        {label}
        <div role="group" aria-labelledby={labelId} className={styles.choices}>
          {choices.map(({ side, team }) => (
            <ChoiceButton key={side} href={signInHref} aria-label={signInLabel(team)}>
              {team.abbreviation}
            </ChoiceButton>
          ))}
        </div>
      </div>
    );
  }

  // Comme SubmitButton : aria-disabled garde le focus, la garde bloque un second envoi.
  function preventDoubleSubmit(event: MouseEvent<HTMLButtonElement>) {
    if (isPending) {
      event.preventDefault();
    }
  }

  return (
    <form action={formAction} className={styles.picker}>
      <input type="hidden" name="gameId" value={gameId} />
      <input type="hidden" name="path" value={path} />
      {label}
      <div role="group" aria-labelledby={labelId} className={styles.choices}>
        {choices.map(({ side, team }) => (
          <ChoiceButton
            key={side}
            type="submit"
            name="pick"
            value={side}
            selected={pick === side}
            disabled={!isOpen}
            aria-disabled={isPending || undefined}
            onClick={preventDoubleSubmit}
            aria-label={choiceLabel(team)}
            className={classNames(isPending && styles.pending)}
          >
            {team.abbreviation}
          </ChoiceButton>
        ))}
      </div>
      <FormError message={state.error && getPredictionErrorMessage(state.error)} />
    </form>
  );
}
