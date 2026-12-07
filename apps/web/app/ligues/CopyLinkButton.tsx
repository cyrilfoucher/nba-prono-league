"use client";

import { useEffect, useRef, useState } from "react";

import { Button } from "../components/Button";
import styles from "./CopyLinkButton.module.css";

interface CopyLinkButtonProps {
  // Chemin de la page d'invitation, sans l'adresse du site (voir getInvitationPath).
  invitationPath: string;
}

// « Lien copié ! » s'efface après ce délai : une nouvelle copie change alors la région
// aria-live, ce qui la fait annoncer.
const COPIED_MESSAGE_DURATION_MS = 3000;

type CopyStatus = { kind: "idle" } | { kind: "copied" } | { kind: "failed"; link: string };

export function CopyLinkButton({ invitationPath }: CopyLinkButtonProps) {
  const [status, setStatus] = useState<CopyStatus>({ kind: "idle" });
  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(resetTimerRef.current), []);

  // L'adresse du site n'est connue que dans le navigateur (local, Preview, Production).
  async function copyLink() {
    clearTimeout(resetTimerRef.current);
    setStatus({ kind: "idle" });
    const link = `${window.location.origin}${invitationPath}`;
    try {
      await navigator.clipboard.writeText(link);
      setStatus({ kind: "copied" });
      resetTimerRef.current = setTimeout(() => {
        setStatus({ kind: "idle" });
      }, COPIED_MESSAGE_DURATION_MS);
    } catch {
      setStatus({ kind: "failed", link });
    }
  }

  return (
    <div className={styles.copy}>
      <Button
        variant="secondary"
        onClick={() => {
          void copyLink();
        }}
      >
        Copier le lien d'invitation
      </Button>
      <p aria-live="polite" className={styles.status}>
        {status.kind === "copied" && "Lien copié !"}
        {status.kind === "failed" && (
          <>
            Copie impossible. Lien à partager : <span className={styles.link}>{status.link}</span>
          </>
        )}
      </p>
    </div>
  );
}
