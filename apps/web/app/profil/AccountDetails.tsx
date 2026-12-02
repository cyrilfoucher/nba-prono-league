import { signOut } from "../accounts/actions";
import { Button } from "../components/Button";
import styles from "./AccountDetails.module.css";
import { formatSignUpDate } from "./format";

interface AccountDetailsProps {
  displayName: string;
  email: string;
  createdAt: Date;
}

export function AccountDetails({ displayName, email, createdAt }: AccountDetailsProps) {
  return (
    <div className={styles.account}>
      <div className={styles.identity}>
        <p className={styles.name}>
          <span className="visually-hidden">Pseudo : </span>
          {displayName}
        </p>
        <p className={styles.email}>
          <span className="visually-hidden">E-mail : </span>
          {email}
        </p>
        <p className={styles.date}>{formatSignUpDate(createdAt)}</p>
      </div>
      <form action={signOut}>
        <Button type="submit" variant="secondary">
          Déconnexion
        </Button>
      </form>
    </div>
  );
}
