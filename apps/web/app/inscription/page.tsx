import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { CenteredCardPage } from "../components/CenteredCardPage";
import { getSafeRedirectPath } from "../accounts/redirect";
import { getCurrentUser } from "../accounts/session";
import { SignUpForm } from "../accounts/SignUpForm";

export const metadata: Metadata = {
  title: "Inscription · PronoLeague",
};

interface SignUpPageProps {
  searchParams: Promise<{ suivant?: string | string[] }>;
}

export default async function SignUpPage({ searchParams }: SignUpPageProps) {
  const { suivant } = await searchParams;
  const nextPath = getSafeRedirectPath(suivant);
  if (await getCurrentUser()) {
    redirect(nextPath);
  }

  return (
    <CenteredCardPage title="Inscription">
      <SignUpForm nextPath={nextPath} />
    </CenteredCardPage>
  );
}
