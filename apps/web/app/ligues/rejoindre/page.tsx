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

interface JoinLeaguePageProps {
  searchParams: Promise<{ code?: string | string[] }>;
}

export default async function JoinLeaguePage({ searchParams }: JoinLeaguePageProps) {
  await connection();
  // Code venu d'un ancien lien d'invitation ; un paramètre répété est ignoré.
  const { code } = await searchParams;
  const initialCode = typeof code === "string" ? code : undefined;
  const user = await requireCurrentUser(
    initialCode === undefined
      ? "/ligues/rejoindre"
      : `/ligues/rejoindre?code=${encodeURIComponent(initialCode)}`,
  );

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
        <JoinLeagueForm initialCode={initialCode} />
      )}
    </CenteredCardPage>
  );
}
