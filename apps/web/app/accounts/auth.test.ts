import { isAPIError, type APIError } from "better-auth/api";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { auth } from "./auth";
import { PASSWORD_REQUIRED_MESSAGE } from "./error-messages";

// Base en mémoire partagée avec les mocks ; les variables d'environnement sont factices
// et posées avant l'import de auth.ts, qui les lit au chargement.
const db = vi.hoisted(() => {
  vi.stubEnv("BETTER_AUTH_SECRET", "secret-factice-pour-les-tests-uniquement");
  vi.stubEnv("BETTER_AUTH_URL", "http://localhost:3000");
  vi.stubEnv("VERCEL_ENV", undefined);
  vi.stubEnv("VERCEL_URL", undefined);
  vi.stubEnv("VERCEL_BRANCH_URL", undefined);
  const user: Record<string, unknown>[] = [];
  const session: Record<string, unknown>[] = [];
  const account: Record<string, unknown>[] = [];
  const verification: Record<string, unknown>[] = [];
  return { user, session, account, verification };
});

// Faux compteur de tentatives : chaque test décide de sa réponse.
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

async function catchAPIError(promise: Promise<unknown>): Promise<APIError> {
  try {
    await promise;
  } catch (error) {
    if (isAPIError(error)) {
      return error;
    }
    throw error;
  }
  throw new Error("Une APIError était attendue");
}

// Transforme les cookies posés par l'inscription en en-tête Cookie d'une requête suivante.
function cookieHeadersFrom(responseHeaders: Headers): Headers {
  const cookie = responseHeaders
    .getSetCookie()
    .map((setCookie) => setCookie.split(";")[0])
    .join("; ");
  return new Headers({ cookie });
}

afterAll(() => {
  vi.unstubAllEnvs();
});

describe("hook d'inscription de auth.ts", () => {
  beforeEach(() => {
    for (const rows of Object.values(db)) {
      rows.length = 0;
    }
    consumeRateLimit.mockReset().mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });
  });

  it("inscrit un joueur valide", async () => {
    await auth.api.signUpEmail({
      body: {
        name: "Joueur_1",
        username: "Joueur_1",
        email: "joueur@example.com",
        password: PASSWORD,
      },
    });
    expect(db.user).toHaveLength(1);
    expect(db.user[0]).toMatchObject({ email: "joueur@example.com" });
  });

  it("inscrit un joueur puis le connecte par e-mail et par pseudo", async () => {
    await auth.api.signUpEmail({
      body: {
        name: "Joueur_1",
        username: "Joueur_1",
        email: "joueur@example.com",
        password: PASSWORD,
      },
    });

    const byEmail = await auth.api.signInEmail({
      body: { email: "joueur@example.com", password: PASSWORD },
    });
    expect(byEmail.token).toEqual(expect.any(String));
    expect(byEmail.user.email).toBe("joueur@example.com");

    // Pseudo tel que saisi : le plugin le passe en minuscules pour retrouver le compte.
    const byUsername = await auth.api.signInUsername({
      body: { username: "Joueur_1", password: PASSWORD },
    });
    expect(byUsername?.token).toEqual(expect.any(String));
    expect(byUsername?.user.username).toBe("joueur_1");
  });

  it("refuse un e-mail invalide avec le message de signUpSchema", async () => {
    const error = await catchAPIError(
      auth.api.signUpEmail({
        body: {
          name: "Joueur_1",
          username: "Joueur_1",
          email: "joueur.example.com",
          password: PASSWORD,
        },
      }),
    );
    expect(error.status).toBe("BAD_REQUEST");
    expect(error.body?.message).toBe("Adresse email invalide");
    expect(db.user).toHaveLength(0);
  });

  it("refuse un champ image et ne crée aucun utilisateur", async () => {
    const error = await catchAPIError(
      auth.api.signUpEmail({
        body: {
          name: "Joueur_1",
          username: "Joueur_1",
          email: "joueur@example.com",
          password: PASSWORD,
          image: "https://example.com/avatar.png",
        },
      }),
    );
    expect(error.status).toBe("BAD_REQUEST");
    expect(error.body?.message).toBe("Inscription invalide");
    expect(db.user).toHaveLength(0);
  });

  it("impose le pseudo validé comme nom et nom affiché", async () => {
    await auth.api.signUpEmail({
      body: {
        name: "Autre",
        displayUsername: "Cyril",
        username: "Joueur_1",
        email: "joueur@example.com",
        password: PASSWORD,
      },
    });
    expect(db.user).toHaveLength(1);
    expect(db.user[0]).toMatchObject({
      name: "Joueur_1",
      displayUsername: "Joueur_1",
      username: "joueur_1",
    });
  });

  it.each([
    ["trop court", "ab", "Un minimum de trois caractères est requis"],
    [
      "avec un accent",
      "Joué",
      "Le pseudo ne peut contenir que des lettres sans accent, des chiffres, des tirets et des tirets bas.",
    ],
  ])(
    "refuse un pseudo %s avec le message de signUpSchema",
    async (_description, username, message) => {
      const error = await catchAPIError(
        auth.api.signUpEmail({
          body: { name: username, username, email: "joueur@example.com", password: PASSWORD },
        }),
      );
      expect(error.status).toBe("BAD_REQUEST");
      expect(error.body?.message).toBe(message);
      expect(db.user).toHaveLength(0);
    },
  );

  it("refuse un mot de passe trop court avec le message de signUpSchema", async () => {
    const error = await catchAPIError(
      auth.api.signUpEmail({
        body: {
          name: "Joueur_1",
          username: "Joueur_1",
          email: "joueur@example.com",
          password: "court",
        },
      }),
    );
    expect(error.status).toBe("BAD_REQUEST");
    expect(error.body?.message).toBe("Un minimum de 12 caractères est requis");
    expect(db.user).toHaveLength(0);
  });

  it("refuse une inscription avec TOO_MANY_REQUESTS quand le compteur dit non, sans créer d'utilisateur", async () => {
    consumeRateLimit.mockResolvedValue({ allowed: false, retryAfterSeconds: 240 });
    // Inscription valide : le refus ne peut venir que de la limite des tentatives.
    const error = await catchAPIError(
      auth.api.signUpEmail({
        body: {
          name: "Joueur_1",
          username: "Joueur_1",
          email: "joueur@example.com",
          password: PASSWORD,
        },
      }),
    );
    expect(error.status).toBe("TOO_MANY_REQUESTS");
    expect(error.body?.message).toBe("Trop de tentatives. Nouvel essai possible dans 4 minutes.");
    expect(consumeRateLimit).toHaveBeenCalledWith(
      expect.anything(),
      expect.stringContaining(":sign-up"),
      expect.any(Number),
      expect.any(Number),
    );
    expect(db.user).toHaveLength(0);
  });

  it.each([
    [
      "e-mail",
      () => auth.api.signInEmail({ body: { email: "joueur@example.com", password: PASSWORD } }),
    ],
    [
      "pseudo",
      () => auth.api.signInUsername({ body: { username: "Joueur_1", password: PASSWORD } }),
    ],
  ])(
    "refuse une connexion par %s avec TOO_MANY_REQUESTS quand le compteur dit non, sans créer de session",
    async (_description, signIn) => {
      await auth.api.signUpEmail({
        body: {
          name: "Joueur_1",
          username: "Joueur_1",
          email: "joueur@example.com",
          password: PASSWORD,
        },
      });
      const sessionsAfterSignUp = db.session.length;
      // Identifiants corrects : le refus ne peut venir que de la limite des tentatives.
      consumeRateLimit.mockResolvedValue({ allowed: false, retryAfterSeconds: 240 });

      const error = await catchAPIError(signIn());

      expect(error.status).toBe("TOO_MANY_REQUESTS");
      expect(error.body?.message).toBe("Trop de tentatives. Nouvel essai possible dans 4 minutes.");
      expect(consumeRateLimit).toHaveBeenCalledWith(
        expect.anything(),
        expect.stringMatching(/^rl:identifier:[0-9a-f]{64}:sign-in$/),
        expect.any(Number),
        expect.any(Number),
      );
      expect(db.session).toHaveLength(sessionsAfterSignUp);
    },
  );

  it("refuse /update-user même avec une session valide", async () => {
    const { headers: responseHeaders } = await auth.api.signUpEmail({
      body: {
        name: "Joueur_1",
        username: "Joueur_1",
        email: "joueur@example.com",
        password: PASSWORD,
      },
      returnHeaders: true,
    });
    const headers = cookieHeadersFrom(responseHeaders);
    // Vérifie que la session est bien reconnue : le refus ne vient pas d'un cookie absent.
    const session = await auth.api.getSession({ headers });
    expect(session?.user.username).toBe("joueur_1");

    const error = await catchAPIError(auth.api.updateUser({ body: { name: "Nouveau" }, headers }));
    expect(error.status).toBe("FORBIDDEN");
    expect(error.body?.message).toBe("La modification du profil n'est pas disponible.");
    expect(db.user[0]).toMatchObject({ name: "Joueur_1", displayUsername: "Joueur_1" });
  });
});

describe("changement de mot de passe et suppression de compte", () => {
  beforeEach(() => {
    for (const rows of Object.values(db)) {
      rows.length = 0;
    }
    consumeRateLimit.mockReset().mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });
  });

  async function signUpAndGetHeaders(): Promise<Headers> {
    const { headers: responseHeaders } = await auth.api.signUpEmail({
      body: {
        name: "Joueur_1",
        username: "Joueur_1",
        email: "joueur@example.com",
        password: PASSWORD,
      },
      returnHeaders: true,
    });
    return cookieHeadersFrom(responseHeaders);
  }

  it("change le mot de passe et révoque les autres sessions", async () => {
    const headers = await signUpAndGetHeaders();
    await auth.api.signInEmail({ body: { email: "joueur@example.com", password: PASSWORD } });
    expect(db.session).toHaveLength(2);

    const result = await auth.api.changePassword({
      body: {
        currentPassword: PASSWORD,
        newPassword: "nouveau-motdepasse",
        revokeOtherSessions: true,
      },
      headers,
    });

    expect(result.token).toEqual(expect.any(String));
    // Les deux anciennes sessions sont supprimées, une nouvelle est créée.
    expect(db.session).toHaveLength(1);
    const signIn = await auth.api.signInEmail({
      body: { email: "joueur@example.com", password: "nouveau-motdepasse" },
    });
    expect(signIn.token).toEqual(expect.any(String));
  });

  it("compte la tentative avec l'id du joueur connecté", async () => {
    const headers = await signUpAndGetHeaders();
    consumeRateLimit.mockClear();

    await auth.api.changePassword({
      body: { currentPassword: PASSWORD, newPassword: "nouveau-motdepasse" },
      headers,
    });

    expect(consumeRateLimit).toHaveBeenCalledWith(
      expect.anything(),
      `rl:identifier:${String(db.user[0]?.id)}:password-check`,
      expect.any(Number),
      expect.any(Number),
    );
  });

  it("refuse un nouveau mot de passe trop court avec le message de signUpSchema", async () => {
    const headers = await signUpAndGetHeaders();

    const error = await catchAPIError(
      auth.api.changePassword({
        body: { currentPassword: PASSWORD, newPassword: "court" },
        headers,
      }),
    );

    expect(error.status).toBe("BAD_REQUEST");
    expect(error.body?.message).toBe("Un minimum de 12 caractères est requis");
  });

  it("refuse un mauvais mot de passe actuel", async () => {
    const headers = await signUpAndGetHeaders();

    const error = await catchAPIError(
      auth.api.changePassword({
        body: { currentPassword: "pas-le-bon-motdepasse", newPassword: "nouveau-motdepasse" },
        headers,
      }),
    );

    expect(error.status).toBe("BAD_REQUEST");
    expect(error.body?.code).toBe("INVALID_PASSWORD");
  });

  it("supprime le compte, ses sessions et ses identifiants avec le bon mot de passe", async () => {
    const headers = await signUpAndGetHeaders();

    await auth.api.deleteUser({ body: { password: PASSWORD }, headers });

    expect(db.user).toHaveLength(0);
    expect(db.session).toHaveLength(0);
    expect(db.account).toHaveLength(0);
  });

  it.each([
    ["sans mot de passe", {}],
    ["avec un mot de passe vide", { password: "" }],
    ["avec un simple token", { token: "un-token" }],
  ])("refuse la suppression %s, même avec une session récente", async (_description, body) => {
    const headers = await signUpAndGetHeaders();

    const error = await catchAPIError(auth.api.deleteUser({ body, headers }));

    expect(error.status).toBe("BAD_REQUEST");
    expect(error.body?.message).toBe(PASSWORD_REQUIRED_MESSAGE);
    expect(db.user).toHaveLength(1);
  });

  it("refuse la suppression avec un mauvais mot de passe", async () => {
    const headers = await signUpAndGetHeaders();

    const error = await catchAPIError(
      auth.api.deleteUser({ body: { password: "pas-le-bon-motdepasse" }, headers }),
    );

    expect(error.status).toBe("BAD_REQUEST");
    expect(error.body?.code).toBe("INVALID_PASSWORD");
    expect(db.user).toHaveLength(1);
  });

  it("refuse la suppression sans session", async () => {
    await signUpAndGetHeaders();

    const error = await catchAPIError(
      auth.api.deleteUser({ body: { password: PASSWORD }, headers: new Headers() }),
    );

    expect(error.status).toBe("UNAUTHORIZED");
    expect(db.user).toHaveLength(1);
  });
});
