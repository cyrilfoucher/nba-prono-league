import type { Metadata } from "next";
import { connection } from "next/server";

import { CenteredCardPage } from "../../components/CenteredCardPage";
import { requireCurrentUser } from "../../accounts/session";
import { CreateLeagueForm } from "../CreateLeagueForm";

export const metadata: Metadata = {
  title: "Créer une ligue · PronoLeague",
};

export default async function CreateLeaguePage() {
  await connection();
  await requireCurrentUser("/ligues/creer");

  return (
    <CenteredCardPage title="Créer une ligue">
      <CreateLeagueForm />
    </CenteredCardPage>
  );
}
