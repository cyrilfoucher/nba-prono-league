import { Button } from "../components/Button";
import { FormError } from "../components/FormError";
import { getJoinLeagueErrorMessage, type JoinLeagueFailure } from "./error-messages";
import styles from "./JoinErrorMessage.module.css";

interface JoinErrorMessageProps {
  error?: JoinLeagueFailure;
  // Pour « déjà membre » : lien vers la ligue en question.
  memberLeagueId?: string;
}

export function JoinErrorMessage({ error, memberLeagueId }: JoinErrorMessageProps) {
  if (error === undefined) {
    return null;
  }
  return (
    <div className={styles.error}>
      <FormError message={getJoinLeagueErrorMessage(error)} />
      {error === "already-member" && memberLeagueId !== undefined && (
        <Button href={`/ligues/${memberLeagueId}`} variant="secondary">
          Voir la ligue
        </Button>
      )}
    </div>
  );
}
