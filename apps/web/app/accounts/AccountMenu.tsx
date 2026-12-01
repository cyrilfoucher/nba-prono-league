import Link from "next/link";
import type { Ref } from "react";

import { Button } from "../components/Button";
import { ProfileIcon } from "../components/icons";
import { signOut } from "./actions";
import styles from "./AccountMenu.module.css";
import type { DisplayUser } from "./session";

interface AccountMenuProps {
  user: DisplayUser | null;
  // Le menu s'en sert pour placer le focus sur « Connexion » à l'ouverture.
  signInLinkRef: Ref<HTMLAnchorElement>;
  // Ferme le menu quand on part vers la connexion ou qu'on se déconnecte.
  onNavigate: () => void;
}

export function AccountMenu({ user, signInLinkRef, onNavigate }: AccountMenuProps) {
  if (user === null) {
    return (
      <div className={styles.account}>
        <Link ref={signInLinkRef} href="/connexion" className={styles.signIn} onClick={onNavigate}>
          <ProfileIcon className={styles.icon} />
          Connexion
        </Link>
      </div>
    );
  }

  return (
    <div className={styles.account}>
      <p className={styles.user}>
        <ProfileIcon className={styles.icon} />
        <span className="visually-hidden">Connecté en tant que </span>
        <span className={styles.name}>{user.displayName}</span>
      </p>
      <form action={signOut} onSubmit={onNavigate}>
        <Button type="submit" variant="secondary">
          Déconnexion
        </Button>
      </form>
    </div>
  );
}
