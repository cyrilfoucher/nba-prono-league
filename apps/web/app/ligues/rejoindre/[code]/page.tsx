import { getJoinLeagueError } from "@repo/core";
import { getLeagueByInviteCode, getLeagueForMember, prisma } from "@repo/db";
import type { Metadata } from "next";
import { connection } from "next/server";

import { CenteredCardPage } from "../../../components/CenteredCardPage";
import { requireCurrentUser } from "../../../accounts/session";
import { Button } from "../../../components/Button";
import { DisabledButton } from "../../../components/DisabledButton";
import { DEMO_RESTRICTION_MESSAGES } from "../../../demo/accounts";
import { FormError } from "../../../components/FormError";
import { formatMemberCount } from "../../format";
import { decodeInviteCodeParam } from "../../invite-code-param";
import { JoinErrorMessage } from "../../JoinErrorMessage";
import { JoinLeagueForm } from "../../JoinLeagueForm";
import { MyLeaguesLink } from "../../MyLeaguesLink";
import { consumeJoinLeagueAttemptOncePerRender } from "../../rate-limit";
import styles from "./page.module.css";

export const metadata: Metadata = {
  title: "Invitation · PronoLeague",
};

interface InvitationPageProps {
  params: Promise<{ code: string }>;
}

function UnknownInvitation() {
  return (
    <CenteredCardPage title="Rejoindre une ligue" backLink={<MyLeaguesLink />}>
      <div className={styles.content}>
        <JoinErrorMessage error="league-not-found" />
        <Button href="/ligues/rejoindre" variant="secondary">
          Saisir un autre code
        </Button>
      </div>
    </CenteredCardPage>
  );
}

// Cette page ne fait que montrer l'invitation : l'adhésion attend le clic sur le bouton,
// pour qu'un simple aperçu du lien (messagerie, robot) n'inscrive personne.
export default async function InvitationPage({ params }: InvitationPageProps) {
  await connection();
  const code = decodeInviteCodeParam((await params).code);
  const user = await requireCurrentUser(
    code === null ? "/ligues/rejoindre" : `/ligues/rejoindre/${encodeURIComponent(code)}`,
  );
  // Avant le compteur, commun à tous les visiteurs de la démo, et sans lire la ligue.
  if (user.isDemo) {
    return (
      <CenteredCardPage title="Rejoindre une ligue" backLink={<MyLeaguesLink />}>
        <DisabledButton
          reason={DEMO_RESTRICTION_MESSAGES.joinLeague}
          reasonId="join-league-disabled-reason"
        >
          Rejoindre la ligue
        </DisabledButton>
      </CenteredCardPage>
    );
  }
  if (code === null) {
    return <UnknownInvitation />;
  }

  // La page révèle le nom de la ligue : elle compte un essai, comme l'adhésion.
  const tooManyAttemptsMessage = await consumeJoinLeagueAttemptOncePerRender(user.id);
  if (tooManyAttemptsMessage !== null) {
    return (
      <CenteredCardPage title="Rejoindre une ligue" backLink={<MyLeaguesLink />}>
        <FormError message={tooManyAttemptsMessage} />
      </CenteredCardPage>
    );
  }

  const invitation = await getLeagueByInviteCode(prisma, code);
  if (invitation === null) {
    return <UnknownInvitation />;
  }

  const isMember = (await getLeagueForMember(prisma, invitation.id, user.id)) !== null;
  const joinError = getJoinLeagueError(invitation.memberCount, isMember);

  return (
    <CenteredCardPage title="Rejoindre une ligue" backLink={<MyLeaguesLink />}>
      <div className={styles.content}>
        <div>
          <p className={styles.question}>Rejoindre la ligue « {invitation.name} » ?</p>
          <p className={styles.members}>{formatMemberCount(invitation.memberCount)}</p>
        </div>
        {joinError === null ? (
          <JoinLeagueForm inviteCode={code} />
        ) : (
          <JoinErrorMessage error={joinError} memberLeagueId={invitation.id} />
        )}
      </div>
    </CenteredCardPage>
  );
}
