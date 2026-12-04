import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { CenteredCardPage } from "../components/CenteredCardPage";
import { getSafeRedirectPath } from "../accounts/redirect";
import { getCurrentUser } from "../accounts/session";
import { SignInForm } from "../accounts/SignInForm";
import styles from "../accounts/AccountForm.module.css";
import { DemoSignInButton } from "../demo/DemoSignInButton";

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
      <div className={styles.form}>
        <SignInForm nextPath={nextPath} />
        <p className={styles.switch}>Ou découvrir l'appli sans compte :</p>
        <DemoSignInButton />
      </div>
    </CenteredCardPage>
  );
}
