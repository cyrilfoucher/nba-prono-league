"use client";

import { useEffect, useRef, useState } from "react";

import { Button } from "../components/Button";
import { DeleteAccountConfirmation } from "./DeleteAccountConfirmation";
import styles from "./ProfileForm.module.css";

export function DeleteAccountForm() {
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
    </div>
  );
}
