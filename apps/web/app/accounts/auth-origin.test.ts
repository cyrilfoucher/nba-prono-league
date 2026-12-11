import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { auth } from "./auth";

// Better Auth coupe son contrôle d'origine quand NODE_ENV vaut « test » ou que TEST est posée
// (par Vitest) : ce fichier les change avant le chargement de Better Auth, pour vérifier ce
// contrôle tel qu'il tourne avec `pnpm dev` et en production.
const db = vi.hoisted(() => {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("TEST", undefined);
  vi.stubEnv("BETTER_AUTH_SECRET", "secret-factice-pour-les-tests-uniquement");
  vi.stubEnv("BETTER_AUTH_URL", "http://localhost:3000");
  vi.stubEnv("VERCEL_ENV", undefined);
  vi.stubEnv("VERCEL_URL", undefined);
  vi.stubEnv("VERCEL_BRANCH_URL", undefined);
  const user: Record<string, unknown>[] = [];
  const session: Record<string, unknown>[] = [];
  const account: Record<string, unknown>[] = [];
  const verification: Record<string, unknown>[] = [];
  const rateLimit: Record<string, unknown>[] = [];
  return { user, session, account, verification, rateLimit };
});

const consumeRateLimit = vi.hoisted(() =>
  vi.fn<() => Promise<{ allowed: boolean; retryAfterSeconds: number }>>(),
);

// Le vrai client Prisma n'est jamais chargé : aucune connexion à Neon.
vi.mock("@repo/db", () => ({ prisma: {}, consumeRateLimit }));
vi.mock("better-auth/adapters/prisma", async () => {
  const { memoryAdapter } = await import("better-auth/adapters/memory");
  return { prismaAdapter: () => memoryAdapter(db) };
});
// Hors de Next, cookies() n'existe pas : le plugin est remplacé par un plugin vide.
vi.mock("better-auth/next-js", () => ({ nextCookies: () => ({ id: "next-cookies" }) }));

const PASSWORD = "motdepasse-solide";

// Adresse du Mac sur le Wi-Fi, différente de BETTER_AUTH_URL, comme avec Expo Go sur un téléphone.
function request(path: string, init: RequestInit): Request {
  return new Request(`http://192.168.1.20:3000/api/auth${path}`, init);
}

async function signUpAndGetToken(): Promise<string> {
  const { headers } = await auth.api.signUpEmail({
    body: {
      name: "Joueur_1",
      username: "Joueur_1",
      email: "joueur@example.com",
      password: PASSWORD,
    },
    returnHeaders: true,
  });
  return String(headers.get("set-auth-token"));
}

afterAll(() => {
  vi.unstubAllEnvs();
});

describe("contrôle d'origine de Better Auth pour l'appli mobile", () => {
  beforeEach(() => {
    for (const rows of Object.values(db)) {
      rows.length = 0;
    }
    consumeRateLimit.mockReset().mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });
  });

  it("accepte une connexion sans cookie ni Origin, sans ajouter l'adresse à trustedOrigins", async () => {
    await signUpAndGetToken();

    const response = await auth.handler(
      request("/sign-in/username", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username: "Joueur_1", password: PASSWORD }),
      }),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("set-auth-token")).toEqual(expect.any(String));
  });

  it("accepte une déconnexion par jeton sans cookie ni Origin", async () => {
    const token = await signUpAndGetToken();

    const response = await auth.handler(
      request("/sign-out", { method: "POST", headers: { authorization: `Bearer ${token}` } }),
    );

    expect(response.status).toBe(200);
    expect(db.session).toHaveLength(0);
  });

  it("refuse une requête qui envoie un cookie sans Origin, même avec un jeton valide", async () => {
    const token = await signUpAndGetToken();

    const response = await auth.handler(
      request("/sign-out", {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, cookie: "autre=valeur" },
      }),
    );

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ code: "MISSING_OR_NULL_ORIGIN" });
    expect(db.session).toHaveLength(1);
  });

  it("refuse toujours un cookie envoyé depuis un autre site", async () => {
    const token = await signUpAndGetToken();

    const response = await auth.handler(
      request("/sign-out", {
        method: "POST",
        headers: {
          cookie: `better-auth.session_token=${encodeURIComponent(token)}`,
          origin: "https://autre-site.example",
        },
      }),
    );

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ code: "INVALID_ORIGIN" });
    expect(db.session).toHaveLength(1);
  });
});
