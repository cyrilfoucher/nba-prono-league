import type { Metadata } from "next";
import { connection } from "next/server";

import { CenteredCardPage } from "../../components/CenteredCardPage";
import { requireCurrentUser } from "../../accounts/session";
import { DisabledButton } from "../../components/DisabledButton";
import { DEMO_RESTRICTION_MESSAGES } from "../../demo/accounts";
import { JoinLeagueForm } from "../JoinLeagueForm";
import { MyLeaguesLink } from "../MyLeaguesLink";

export const metadata: Metadata = {
  title: "Rejoindre une ligue · PronoLeague",
};

export default async function JoinLeaguePage() {
  await connection();
  const user = await requireCurrentUser("/ligues/rejoindre");

  return (
    <CenteredCardPage title="Rejoindre une ligue" backLink={<MyLeaguesLink />}>
      {user.isDemo ? (
        <DisabledButton
          reason={DEMO_RESTRICTION_MESSAGES.joinLeague}
          reasonId="join-league-disabled-reason"
        >
          Rejoindre la ligue
        </DisabledButton>
      ) : (
        <JoinLeagueForm />
      )}
    </CenteredCardPage>
  );
}
