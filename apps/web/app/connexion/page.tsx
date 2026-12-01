import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { CenteredCardPage } from "../components/CenteredCardPage";
import { getSafeRedirectPath } from "../accounts/redirect";
import { getCurrentUser } from "../accounts/session";
import { SignInForm } from "../accounts/SignInForm";

export const metadata: Metadata = {
  title: "Connexion · PronoLeague",
};

interface SignInPageProps {
  searchParams: Promise<{ suivant?: string | string[] }>;
}

export default async function SignInPage({ searchParams }: SignInPageProps) {
  const { suivant } = await searchParams;
  const nextPath = getSafeRedirectPath(suivant);
  if (await getCurrentUser()) {
    redirect(nextPath);
  }

  return (
    <CenteredCardPage title="Connexion">
      <SignInForm nextPath={nextPath} />
    </CenteredCardPage>
  );
}
