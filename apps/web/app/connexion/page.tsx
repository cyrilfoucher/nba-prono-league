import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { AccountPage } from "../accounts/AccountPage";
import { getCurrentUser } from "../accounts/session";
import { SignInForm } from "../accounts/SignInForm";

export const metadata: Metadata = {
  title: "Connexion · PronoLeague",
};

export default async function SignInPage() {
  if (await getCurrentUser()) {
    redirect("/");
  }

  return (
    <AccountPage title="Connexion">
      <SignInForm />
    </AccountPage>
  );
}
