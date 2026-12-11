type SessionExpiredListener = () => void;

const listeners = new Set<SessionExpiredListener>();

// Prévient l'état de session de l'appli quand le serveur refuse le jeton (ADR 0014). Renvoie la
// fonction de désabonnement.
export function onSessionExpired(listener: SessionExpiredListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function notifySessionExpired(): void {
  // Copie : un abonné peut se désabonner pendant l'appel.
  for (const listener of [...listeners]) {
    listener();
  }
}
