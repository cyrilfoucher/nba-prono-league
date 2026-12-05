"use client";

import { useActionState } from "react";

import type { ButtonVariant } from "../../components/Button";
import { FormError } from "../../components/FormError";
import { SubmitButton } from "../../components/SubmitButton";
import { joinBetAction, leaveBetAction, type BetMembershipState } from "../bet-actions";
import styles from "./BetMembershipButton.module.css";

const INITIAL_STATE: BetMembershipState = {};

interface BetMembershipButtonProps {
  betId: string;
  isParticipant: boolean;
}

// La clé recrée le formulaire au changement d'action : l'erreur de l'ancienne disparaît.
export function BetMembershipButton({ betId, isParticipant }: BetMembershipButtonProps) {
  return isParticipant ? (
    <MembershipForm
      key="leave"
      betId={betId}
      action={leaveBetAction}
      label="Se retirer du pari"
      pendingLabel="Retrait…"
      variant="secondary"
    />
  ) : (
    <MembershipForm
      key="join"
      betId={betId}
      action={joinBetAction}
      label="S'inscrire au pari"
      pendingLabel="Inscription…"
      variant="primary"
    />
  );
}

interface MembershipFormProps {
  betId: string;
  action: (state: BetMembershipState, formData: FormData) => Promise<BetMembershipState>;
  label: string;
  pendingLabel: string;
  variant: ButtonVariant;
}

function MembershipForm({ betId, action, label, pendingLabel, variant }: MembershipFormProps) {
  const [state, formAction] = useActionState(action, INITIAL_STATE);
  return (
    <form action={formAction} className={styles.form}>
      <FormError message={state.error} />
      <input type="hidden" name="betId" value={betId} />
      <SubmitButton pendingLabel={pendingLabel} variant={variant}>
        {label}
      </SubmitButton>
    </form>
  );
}
