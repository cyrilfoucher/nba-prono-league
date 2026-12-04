import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";

import { isDemoAccount } from "../demo/accounts";
import { auth } from "./auth";
import { withNextPath } from "./redirect";

// Ce que le navigateur reçoit : jamais l'id, seulement le nom affiché.
export interface DisplayUser {
  displayName: string;
}

// Réservé au serveur (pages, actions) : l'id ne part pas vers les composants clients.
export interface CurrentUser extends DisplayUser {
  id: string;
  // Compte de démo : certaines actions lui sont refusées (voir docs/decisions/0009).
  isDemo: boolean;
}

export function toDisplayUser(user: CurrentUser): DisplayUser {
  return { displayName: user.displayName };
}

// Seul endroit de l'appli qui lit la session. cache() : une seule lecture par rendu.
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    return null;
  }
  const { id, displayUsername, username, name } = session.user;
  return { id, displayName: displayUsername ?? username ?? name, isDemo: isDemoAccount(username) };
});

// Pour une page réservée aux joueurs connectés : un visiteur part vers la connexion,
// qui le ramènera ensuite sur `path`.
export async function requireCurrentUser(path: string): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (user === null) {
    redirect(withNextPath("/connexion", path));
  }
  return user;
}
