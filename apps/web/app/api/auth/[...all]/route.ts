import { toNextJsHandler } from "better-auth/next-js";

import { auth } from "../../../accounts/auth";

// Reçoit toutes les requêtes de Better Auth : inscription, connexion, déconnexion, session.
export const { GET, POST } = toNextJsHandler(auth);
