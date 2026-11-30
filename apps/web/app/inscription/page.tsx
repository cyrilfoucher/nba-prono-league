import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { AccountPage } from "../accounts/AccountPage";
import { getCurrentUser } from "../accounts/session";
import { SignUpForm } from "../accounts/SignUpForm";

export const metadata: Metadata = {
  title: "Inscription · PronoLeague",
};

export default async function SignUpPage() {
  if (await getCurrentUser()) {
    redirect("/");
  }

  return (
    <AccountPage title="Inscription">
      <SignUpForm />
    </AccountPage>
  );
}
