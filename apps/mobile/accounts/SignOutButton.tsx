import { useState } from "react";

import { Button } from "../components/Button";
import { useSession } from "./SessionProvider";

// Le retour à l'écran de connexion vient du layout racine, qui suit l'état de la session.
export function SignOutButton() {
  const { signOut } = useSession();
  const [isPending, setIsPending] = useState(false);

  function handlePress() {
    setIsPending(true);
    // signOut repasse toujours la session à « déconnecté », même si le stockage échoue.
    signOut().catch(() => {
      setIsPending(false);
    });
  }

  return (
    <Button
      label="Déconnexion"
      pendingLabel="Déconnexion…"
      variant="secondary"
      isPending={isPending}
      onPress={handlePress}
    />
  );
}
