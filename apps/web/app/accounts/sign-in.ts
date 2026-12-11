import { isAPIError } from "better-auth/api";

import { DEMO_ACCOUNT } from "../demo/accounts";
import { auth } from "./auth";
import { getSignInErrorMessage, TOO_MANY_ATTEMPTS_CODE } from "./error-messages";

// Connexion commune au site (Server Actions de actions.ts) et à l'appli mobile (/api/mobile/*).
// Hors d'un fichier "use server", où toute fonction exportée deviendrait une action.

export const DEMO_UNAVAILABLE_MESSAGE = "La démo n'est pas disponible pour le moment.";

// Renvoie les en-têtes de la réponse de Better Auth : le jeton signé y est dans set-auth-token
// (plugin bearer). Lève l'APIError de Better Auth si la connexion est refusée.
export async function signInWithIdentifier(
  identifier: string,
  password: string,
  headers: Headers,
): Promise<Headers> {
  // Un pseudo ne peut pas contenir « @ » (règle de signUpSchema) : c'est donc un e-mail.
  if (identifier.includes("@")) {
    const result = await auth.api.signInEmail({
      body: { email: identifier, password },
      headers,
      returnHeaders: true,
    });
    return result.headers;
  }
  const result = await auth.api.signInUsername({
    body: { username: identifier, password },
    headers,
    returnHeaders: true,
  });
  return result.headers;
}

// Le mot de passe de démo reste sur le serveur : il n'est jamais renvoyé ni journalisé.
export function readDemoPassword(): string | null {
  const password = process.env.DEMO_PASSWORD;
  if (!password) {
    console.error("Variable d'environnement manquante : DEMO_PASSWORD");
    return null;
  }
  return password;
}

export type DemoSignInResult =
  | { ok: true; responseHeaders: Headers }
  | { ok: false; error: "too-many-attempts" | "unavailable"; message: string };

export async function signInDemoAccount(
  password: string,
  headers: Headers,
): Promise<DemoSignInResult> {
  try {
    const result = await auth.api.signInUsername({
      body: { username: DEMO_ACCOUNT.username, password },
      headers,
      returnHeaders: true,
    });
    return { ok: true, responseHeaders: result.headers };
  } catch (error) {
    if (!isAPIError(error)) {
      throw error;
    }
    // Limite atteinte : le message du limiteur donne le délai d'attente.
    if (error.body?.code === TOO_MANY_ATTEMPTS_CODE) {
      return { ok: false, error: "too-many-attempts", message: getSignInErrorMessage(error) };
    }
    // Par exemple : la démo n'a pas encore été créée par /api/demo/reset, ou DEMO_PASSWORD
    // a changé depuis la dernière réinitialisation.
    console.error("Échec de la connexion au compte de démo", error.status, error.body?.code);
    return { ok: false, error: "unavailable", message: DEMO_UNAVAILABLE_MESSAGE };
  }
}
