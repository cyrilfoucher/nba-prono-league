import { classNames } from "../../components/class-names";
import { CopyLinkButton } from "../CopyLinkButton";
import { getInvitationPath } from "../invitation-path";
import styles from "./InviteDetails.module.css";

interface InviteDetailsProps {
  inviteCode: string;
  // Les deux valent null si le créateur a supprimé son compte : la ligue n'est alors plus
  // trouvable. creatorUsername (en minuscules) sert au lien, creatorDisplayName à l'affichage.
  creatorUsername: string | null;
  creatorDisplayName: string | null;
  isDemoLeague: boolean;
}

// Contenu de la carte « Inviter des amis » : de quoi inviter à l'oral ou par un lien.
export function InviteDetails({
  inviteCode,
  creatorUsername,
  creatorDisplayName,
  isDemoLeague,
}: InviteDetailsProps) {
  if (isDemoLeague) {
    return <p className={styles.label}>Les invitations sont désactivées pour la ligue de démo.</p>;
  }
  if (creatorUsername === null) {
    return <p className={styles.label}>Les invitations ne sont plus possibles pour cette ligue.</p>;
  }
  return (
    <>
      <dl className={styles.details}>
        <div className={styles.item}>
          <dt className={styles.label}>Pseudo du créateur</dt>
          <dd className={styles.value}>{creatorDisplayName ?? creatorUsername}</dd>
        </div>
        <div className={styles.item}>
          <dt className={styles.label}>Code d'invitation</dt>
          <dd className={classNames(styles.value, styles.code)}>{inviteCode}</dd>
        </div>
      </dl>
      <CopyLinkButton invitationPath={getInvitationPath(creatorUsername, inviteCode)} />
    </>
  );
}
