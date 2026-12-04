import type { Metadata } from "next";
import { connection } from "next/server";

import { CenteredCardPage } from "../../components/CenteredCardPage";
import { requireCurrentUser } from "../../accounts/session";
import { DisabledButton } from "../../components/DisabledButton";
import { DEMO_RESTRICTION_MESSAGES } from "../../demo/accounts";
import { CreateLeagueForm } from "../CreateLeagueForm";
import { MyLeaguesLink } from "../MyLeaguesLink";

export const metadata: Metadata = {
  title: "Créer une ligue · PronoLeague",
};

export default async function CreateLeaguePage() {
  await connection();
  const user = await requireCurrentUser("/ligues/creer");

  return (
    <CenteredCardPage title="Créer une ligue" backLink={<MyLeaguesLink />}>
      {user.isDemo ? (
        <DisabledButton
          reason={DEMO_RESTRICTION_MESSAGES.createLeague}
          reasonId="create-league-disabled-reason"
        >
          Créer la ligue
        </DisabledButton>
      ) : (
        <CreateLeagueForm />
      )}
    </CenteredCardPage>
  );
}
