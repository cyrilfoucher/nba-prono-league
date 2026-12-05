import { getCurrentParisDay, signUpSchema } from "@repo/core";
import { DemoAccountConflictError, prisma, resetDemo, type ResetDemoResult } from "@repo/db";
import { generateRandomString, hashPassword } from "better-auth/crypto";

import { DEMO_ACCOUNT, DEMO_LEAGUE_NAME, DEMO_PLAYERS } from "../../../demo/accounts";
import { isAuthorized, missingEnvResponse, readEnv } from "../../protected-route";

// La transaction du reset peut durer jusqu'à 30 s : sans cette valeur, Vercel couperait la
// fonction plus tôt si le projet n'utilise pas Fluid Compute (10 s par défaut).
export const maxDuration = 60;

// Même format que les ids créés par Better Auth (generateId de @better-auth/core).
function generateId(): string {
  return generateRandomString(32, "a-z", "A-Z", "0-9");
}

// Seuls le nom et le code (erreurs Prisma) sont journalisés : l'objet complet peut contenir
// des valeurs de la base (pseudo, e-mail) ou la requête envoyée.
function describeError(error: unknown): { name: string; code?: string } {
  const name = error instanceof Error ? error.name : "UnknownError";
  if (typeof error === "object" && error !== null && "code" in error) {
    const { code } = error;
    if (typeof code === "string") {
      return { name, code };
    }
  }
  return { name };
}

// Recrée la démo à partir des matchs déjà en base : aucun appel à BALLDONTLIE.
export async function GET(request: Request): Promise<Response> {
  const secret = readEnv("DEMO_RESET_SECRET");
  if (secret === null) {
    return missingEnvResponse("DEMO_RESET_SECRET");
  }

  if (!isAuthorized(request, secret)) {
    return Response.json({ error: "Non autorisé" }, { status: 401 });
  }

  const demoPassword = readEnv("DEMO_PASSWORD");
  if (demoPassword === null) {
    return missingEnvResponse("DEMO_PASSWORD");
  }
  if (readEnv("DATABASE_URL") === null) {
    return missingEnvResponse("DATABASE_URL");
  }
  // Better Auth refuserait la connexion avec un mot de passe hors des longueurs permises.
  // Le message ne contient jamais le mot de passe.
  if (!signUpSchema.shape.password.safeParse(demoPassword).success) {
    return Response.json(
      { error: "DEMO_PASSWORD ne respecte pas les règles des mots de passe" },
      { status: 500 },
    );
  }

  let result: ResetDemoResult;
  try {
    // Haché hors de la transaction : le hachage (scrypt) prend du temps sans toucher à la base.
    const passwordHash = await hashPassword(demoPassword);
    result = await resetDemo(
      prisma,
      {
        account: { ...DEMO_ACCOUNT, passwordHash },
        players: DEMO_PLAYERS,
        leagueName: DEMO_LEAGUE_NAME,
        today: getCurrentParisDay(),
      },
      generateId,
    );
  } catch (error) {
    console.error("Échec de la réinitialisation de la démo", describeError(error));
    // Message sans pseudo ni e-mail : il ne doit rien révéler d'un vrai compte.
    const message =
      error instanceof DemoAccountConflictError
        ? "Réinitialisation annulée : un compte existant porte un pseudo de démo"
        : "Échec de la réinitialisation en base";
    return Response.json({ error: message }, { status: 500 });
  }

  return Response.json(result);
}
