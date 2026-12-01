import type { Metadata } from "next";
import { connection } from "next/server";

import { CenteredCardPage } from "../../components/CenteredCardPage";
import { requireCurrentUser } from "../../accounts/session";
import { JoinLeagueForm } from "../JoinLeagueForm";
import { MyLeaguesLink } from "../MyLeaguesLink";

export const metadata: Metadata = {
  title: "Rejoindre une ligue · PronoLeague",
};

export default async function JoinLeaguePage() {
  await connection();
  await requireCurrentUser("/ligues/rejoindre");

  return (
    <CenteredCardPage title="Rejoindre une ligue" backLink={<MyLeaguesLink />}>
      <JoinLeagueForm />
    </CenteredCardPage>
  );
}
