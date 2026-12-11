import { toNextJsHandler } from "better-auth/next-js";

import { auth } from "../../../accounts/auth";
import { hideAuthToken } from "../../../accounts/hide-auth-token";

const handler = toNextJsHandler(auth);

// Reçoit toutes les requêtes de Better Auth : inscription, connexion, déconnexion, session.
export async function GET(request: Request): Promise<Response> {
  return hideAuthToken(await handler.GET(request));
}

export async function POST(request: Request): Promise<Response> {
  return hideAuthToken(await handler.POST(request));
}
