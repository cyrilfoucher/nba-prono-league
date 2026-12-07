import { getJoinLeagueError, joinLeagueSchema } from "@repo/core";
import { getLeagueForMember, getLeagueInvitation, prisma } from "@repo/db";
import type { Metadata } from "next";
import { connection } from "next/server";

import { CenteredCardPage } from "../../../../components/CenteredCardPage";
import { requireCurrentUser } from "../../../../accounts/session";
import { Button } from "../../../../components/Button";
import { DisabledButton } from "../../../../components/DisabledButton";
import { DEMO_RESTRICTION_MESSAGES, isDemoLeagueCreator } from "../../../../demo/accounts";
import { FormError } from "../../../../components/FormError";
import { formatMemberCount } from "../../../format";
import { getInvitationPath } from "../../../invitation-path";
import { JoinErrorMessage } from "../../../JoinErrorMessage";
import { JoinLeagueForm } from "../../../JoinLeagueForm";
import { MyLeaguesLink } from "../../../MyLeaguesLink";
import { consumeJoinLeagueAttemptOncePerRender } from "../../../rate-limit";
import { decodeUrlParam } from "../../../url-param";
import styles from "./page.module.css";

export const metadata: Metadata = {
  title: "Invitation · PronoLeague",
};

interface InvitationPageProps {
  params: Promise<{ creatorUsername: string; code: string }>;
}

function UnknownInvitation() {
  return (
    <CenteredCardPage title="Rejoindre une ligue" backLink={<MyLeaguesLink />}>
      <div className={styles.content}>
        <JoinErrorMessage error="league-not-found" />
        <Button href="/ligues/rejoindre" variant="secondary">
          Saisir à nouveau le pseudo et le code
        </Button>
      </div>
    </CenteredCardPage>
  );
}

// Cette page ne fait que montrer l'invitation : l'adhésion attend le clic sur le bouton,
// pour qu'un simple aperçu du lien (messagerie, robot) n'inscrive personne.
export default async function InvitationPage({ params }: InvitationPageProps) {
  await connection();
  const segments = await params;
  const creatorUsername = decodeUrlParam(segments.creatorUsername);
  const code = decodeUrlParam(segments.code);
  const user = await requireCurrentUser(
    creatorUsername === null || code === null
      ? "/ligues/rejoindre"
      : getInvitationPath(creatorUsername, code),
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

  // Une adresse mal formée ne peut désigner aucune ligue : aucun essai n'est compté.
  const parsed = joinLeagueSchema.safeParse({ creatorUsername, code });
  if (!parsed.success) {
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

  // Même refus que l'action : la ligue de démo n'est jamais montrée.
  if (isDemoLeagueCreator(parsed.data.creatorUsername)) {
    return (
      <CenteredCardPage title="Rejoindre une ligue" backLink={<MyLeaguesLink />}>
        <JoinErrorMessage error="demo-league" />
      </CenteredCardPage>
    );
  }

  const invitation = await getLeagueInvitation(prisma, parsed.data);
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
          <p className={styles.members}>Créée par {invitation.creatorName}</p>
          <p className={styles.members}>{formatMemberCount(invitation.memberCount)}</p>
        </div>
        {joinError === null ? (
          <JoinLeagueForm invitation={parsed.data} />
        ) : (
          <JoinErrorMessage error={joinError} memberLeagueId={invitation.id} />
        )}
      </div>
    </CenteredCardPage>
  );
}
