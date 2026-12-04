"use client";

import { useEffect, useRef, useState } from "react";

import { Button } from "../components/Button";
import { DisabledButton } from "../components/DisabledButton";
import { DeleteAccountConfirmation } from "./DeleteAccountConfirmation";
import styles from "./ProfileForm.module.css";

interface DeleteAccountFormProps {
  // Présent quand le compte ne peut pas être supprimé : le bouton est désactivé.
  disabledReason?: string;
}

export function DeleteAccountForm({ disabledReason }: DeleteAccountFormProps) {
  const [confirming, setConfirming] = useState(false);
  const openButtonRef = useRef<HTMLButtonElement>(null);
  const cancelled = useRef(false);

  useEffect(() => {
    if (!confirming && cancelled.current) {
      openButtonRef.current?.focus();
    }
  }, [confirming]);

  if (confirming) {
    return (
      <DeleteAccountConfirmation
        onCancel={() => {
          cancelled.current = true;
          setConfirming(false);
        }}
      />
    );
  }

  return (
    <div className={styles.form}>
      <p className={styles.text}>
        Supprime définitivement le compte et toutes les données qui y sont liées.
      </p>
      {disabledReason !== undefined ? (
        <DisabledButton
          variant="danger"
          reason={disabledReason}
          reasonId="delete-account-disabled-reason"
          className={styles.submit}
        >
          Supprimer le compte
        </DisabledButton>
      ) : (
        <Button
          ref={openButtonRef}
          variant="danger"
          className={styles.submit}
          onClick={() => {
            setConfirming(true);
          }}
        >
          Supprimer le compte
        </Button>
      )}
    </div>
  );
}
