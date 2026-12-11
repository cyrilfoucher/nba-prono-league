import { signUpSchema } from "@repo/core";
import { prisma } from "@repo/db";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { bearer, username } from "better-auth/plugins";

import { IP_ADDRESS_HEADERS } from "../api/client-ip";
import {
  DEMO_RESTRICTION_MESSAGES,
  isDemoAccount,
  isDemoEmail,
  isDemoUsername,
} from "../demo/accounts";
import { PASSWORD_REQUIRED_MESSAGE } from "./error-messages";
import { enforceRateLimit, RATE_LIMITED_PATHS } from "./rate-limit";

const INVALID_SIGN_UP_MESSAGE = "Inscription invalide";
const INVALID_NEW_PASSWORD_MESSAGE = "Nouveau mot de passe invalide";
const USERNAME_TAKEN_MESSAGE = "Ce pseudo est déjà pris.";
const EMAIL_TAKEN_MESSAGE = "Un compte existe déjà avec cet e-mail.";

// Refusés au compte de démo (voir docs/decisions/0009). Mot de passe et suppression : aussi
// dans les Server Actions. Sessions : le compte est partagé, la liste exposerait les sessions
// (IP, navigateur, token) des autres visiteurs, et la révocation permettrait de les déconnecter.
const DEMO_RESTRICTED_PATHS: Partial<Record<string, string>> = {
  "/change-password": DEMO_RESTRICTION_MESSAGES.changePassword,
  "/delete-user": DEMO_RESTRICTION_MESSAGES.deleteAccount,
  "/list-sessions": DEMO_RESTRICTION_MESSAGES.manageSessions,
  "/revoke-session": DEMO_RESTRICTION_MESSAGES.manageSessions,
  "/revoke-sessions": DEMO_RESTRICTION_MESSAGES.manageSessions,
  "/revoke-other-sessions": DEMO_RESTRICTION_MESSAGES.manageSessions,
};

const { password: passwordSchema, username: usernameSchema } = signUpSchema.shape;

// Les longueurs viennent de signUpSchema (@repo/core) : aucun nombre recopié ici.
function requireLength(length: number | null, field: string): number {
  if (length === null) {
    throw new Error(`signUpSchema doit définir les longueurs min et max de « ${field} ».`);
  }
  return length;
}

// Le body arrive avant la validation de Better Auth : sa forme n'est pas garantie.
function readBodyField(body: unknown, field: string): unknown {
  return typeof body === "object" && body !== null ? Reflect.get(body, field) : undefined;
}

function isPreview(): boolean {
  return process.env.VERCEL_ENV === "preview";
}

// Chaque déploiement Preview a sa propre adresse, que Vercel fournit sans « https:// ».
function getBaseURL(): string | undefined {
  const vercelUrl = process.env.VERCEL_URL;
  if (isPreview() && vercelUrl) {
    return `https://${vercelUrl}`;
  }
  const url = process.env.BETTER_AUTH_URL;
  // Sans adresse, Better Auth la déduirait de l'en-tête Host, que le client contrôle,
  // en écrivant seulement un avertissement dans les logs.
  if (process.env.VERCEL_ENV === "production" && !url) {
    throw new Error("BETTER_AUTH_URL doit être définie en Production.");
  }
  return url;
}

function getTrustedOrigins(): string[] {
  const branchUrl = process.env.VERCEL_BRANCH_URL;
  return isPreview() && branchUrl ? [`https://${branchUrl}`] : [];
}

interface HookSessionUser {
  id: string;
  username: string | null | undefined;
}

// Ce hook passe avant celui du plugin bearer, qui n'a pas encore changé le jeton en cookie :
// getSessionFromCtx n'y verrait pas le joueur connecté par l'appli mobile. auth.api.getSession
// repasse par tous les hooks, comme getCurrentUser, et reconnaît le cookie comme le jeton.
async function readHookSessionUser(headers: Headers | undefined): Promise<HookSessionUser | null> {
  if (headers === undefined) {
    return null;
  }
  const session = await auth.api.getSession({ headers });
  return session === null ? null : { id: session.user.id, username: session.user.username };
}

export const auth = betterAuth({
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  secret: process.env.BETTER_AUTH_SECRET,
  baseURL: getBaseURL(),
  trustedOrigins: getTrustedOrigins(),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: requireLength(passwordSchema.minLength, "password"),
    maxPasswordLength: requireLength(passwordSchema.maxLength, "password"),
  },
  user: {
    deleteUser: { enabled: true },
  },
  rateLimit: {
    // Explicite : sinon la limite n'est active qu'en production.
    enabled: true,
    storage: "database",
    // Déjà limitées par enforceRateLimit dans le hook, qui couvre aussi les Server Actions.
    customRules: Object.fromEntries(RATE_LIMITED_PATHS.map((path) => [path, false])),
  },
  advanced: {
    ipAddress: { ipAddressHeaders: IP_ADDRESS_HEADERS },
  },
  hooks: {
    // Même validation que le formulaire, pour refuser une requête qui le contourne.
    before: createAuthMiddleware(async (ctx) => {
      // La V1 n'a pas d'écran de modification du profil : la route reste fermée.
      if (ctx.path === "/update-user") {
        throw new APIError("FORBIDDEN", {
          message: "La modification du profil n'est pas disponible.",
        });
      }
      // Lue au plus une fois, pour le refus du compte de démo puis pour le limiteur.
      let session: Promise<HookSessionUser | null> | undefined;
      const readSession = () => (session ??= readHookSessionUser(ctx.headers));
      // Avant le limiteur : ce refus ne vérifie aucun mot de passe, il n'a pas à compter.
      const demoRestriction = DEMO_RESTRICTED_PATHS[ctx.path];
      if (demoRestriction !== undefined) {
        if (isDemoAccount((await readSession())?.username ?? null)) {
          throw new APIError("FORBIDDEN", { message: demoRestriction });
        }
      }
      // auth.api.* (Server Actions) ne passe pas par le limiteur intégré de Better Auth.
      await enforceRateLimit(ctx, async () => (await readSession())?.id ?? null);
      if (ctx.path === "/change-password") {
        const newPassword = readBodyField(ctx.body, "newPassword");
        if (typeof newPassword !== "string") {
          throw new APIError("BAD_REQUEST", { message: INVALID_NEW_PASSWORD_MESSAGE });
        }
        // La requête n'a pas de confirmation : seul newPassword suit la règle de l'inscription.
        const result = passwordSchema.safeParse(newPassword);
        if (!result.success) {
          throw new APIError("BAD_REQUEST", {
            message: result.error.issues[0]?.message ?? INVALID_NEW_PASSWORD_MESSAGE,
          });
        }
        return;
      }
      // Sans mot de passe, Better Auth supprimerait le compte sur simple session récente.
      if (ctx.path === "/delete-user") {
        const password = readBodyField(ctx.body, "password");
        if (typeof password !== "string" || password === "") {
          throw new APIError("BAD_REQUEST", { message: PASSWORD_REQUIRED_MESSAGE });
        }
        return;
      }
      if (ctx.path !== "/sign-up/email") {
        return;
      }
      // La fusion ci-dessous garderait une image envoyée en contournant le formulaire.
      if (typeof ctx.body === "object" && ctx.body !== null && "image" in ctx.body) {
        throw new APIError("BAD_REQUEST", { message: INVALID_SIGN_UP_MESSAGE });
      }
      const result = await signUpSchema.safeParseAsync(ctx.body);
      if (!result.success) {
        throw new APIError("BAD_REQUEST", {
          message: result.error.issues[0]?.message ?? INVALID_SIGN_UP_MESSAGE,
        });
      }
      // Fusionné avec le body reçu (ces clés gagnent, les autres sont gardées) :
      // les noms affichés sont forcés au pseudo validé.
      const { username: validUsername } = result.data;
      // Sinon, un inscrit au pseudo ou à l'e-mail de démo bloquerait la réinitialisation.
      if (isDemoUsername(validUsername)) {
        throw new APIError("BAD_REQUEST", { message: USERNAME_TAKEN_MESSAGE });
      }
      if (isDemoEmail(result.data.email)) {
        throw new APIError("BAD_REQUEST", { message: EMAIL_TAKEN_MESSAGE });
      }
      return {
        context: {
          body: { ...result.data, name: validUsername, displayUsername: validUsername },
        },
      };
    }),
  },
  plugins: [
    username({
      minUsernameLength: requireLength(usernameSchema.minLength, "username"),
      maxUsernameLength: requireLength(usernameSchema.maxLength, "username"),
      usernameValidator: (value) => usernameSchema.safeParse(value).success,
      immutableUsername: true,
    }),
    // Appli mobile : le jeton signé de « Authorization: Bearer » vaut le cookie de session.
    bearer({ requireSignature: true }),
    // En dernier : permet aux Server Actions de poser le cookie de session.
    nextCookies(),
  ],
});
