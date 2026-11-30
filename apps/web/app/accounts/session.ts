import { headers } from "next/headers";
import { cache } from "react";

import { auth } from "./auth";

export interface CurrentUser {
  displayName: string;
}

// Seul endroit de l'appli qui lit la session. cache() : une seule lecture par rendu.
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    return null;
  }
  const { displayUsername, username, name } = session.user;
  return { displayName: displayUsername ?? username ?? name };
});
