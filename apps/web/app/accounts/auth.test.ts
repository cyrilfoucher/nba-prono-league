import { isAPIError, type APIError } from "better-auth/api";
import { hashPassword } from "better-auth/crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { GET, POST } from "../api/auth/[...all]/route";
import { auth } from "./auth";
import { PASSWORD_REQUIRED_MESSAGE } from "./error-messages";
import { signInWithIdentifier } from "./sign-in";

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
  // Limiteur intégré de Better Auth, utilisé par les requêtes HTTP (auth.handler).
  const rateLimit: Record<string, unknown>[] = [];
  return { user, session, account, verification, rateLimit };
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
// Hors de Next, cookies() n'existe pas : le plugin est remplacé par un plugin vide. La route
// HTTP garde le vrai toNextJsHandler.
vi.mock("better-auth/next-js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("better-auth/next-js")>()),
  nextCookies: () => ({ id: "next-cookies" }),
}));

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

// En-tête de l'appli mobile : le jeton signé renvoyé par le plugin bearer à la connexion.
function bearerHeadersFrom(responseHeaders: Headers): Headers {
  const token = responseHeaders.get("set-auth-token");
  if (token === null) {
    throw new Error("Jeton set-auth-token attendu");
  }
  return new Headers({ authorization: `Bearer ${token}` });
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

describe("compte de démo dans le hook de auth.ts", () => {
  const DEMO_PASSWORD = "motdepasse-demo-solide";

  beforeEach(() => {
    for (const rows of Object.values(db)) {
      rows.length = 0;
    }
    consumeRateLimit.mockReset().mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });
  });

  // L'inscription refuse le pseudo de démo : le compte est écrit dans la base comme le fait
  // /api/demo/reset (ligne account « credential », mot de passe haché par Better Auth).
  async function createDemoAccountAndSignIn(
    credential: "cookie" | "bearer" = "cookie",
  ): Promise<Headers> {
    const now = new Date();
    db.user.push({
      id: "demo-user-id",
      name: "Demo",
      email: "demo@demo.invalid",
      emailVerified: false,
      username: "demo",
      displayUsername: "Demo",
      createdAt: now,
      updatedAt: now,
    });
    db.account.push({
      id: "demo-account-id",
      accountId: "demo-user-id",
      providerId: "credential",
      userId: "demo-user-id",
      password: await hashPassword(DEMO_PASSWORD),
      createdAt: now,
      updatedAt: now,
    });
    const { headers: responseHeaders } = await auth.api.signInUsername({
      body: { username: "Demo", password: DEMO_PASSWORD },
      returnHeaders: true,
    });
    return credential === "cookie"
      ? cookieHeadersFrom(responseHeaders)
      : bearerHeadersFrom(responseHeaders);
  }

  async function signUpPlayer(): Promise<Headers> {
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

  // Un appel par route restreinte, avec les arguments attendus par Better Auth.
  const RESTRICTED_CALLS: [string, string, (headers: Headers) => Promise<unknown>][] = [
    [
      "/change-password",
      "Le compte de démo ne permet pas de changer le mot de passe.",
      (headers) =>
        auth.api.changePassword({
          body: { currentPassword: DEMO_PASSWORD, newPassword: "nouveau-motdepasse" },
          headers,
        }),
    ],
    [
      "/delete-user",
      "Le compte de démo ne peut pas être supprimé.",
      (headers) => auth.api.deleteUser({ body: { password: DEMO_PASSWORD }, headers }),
    ],
    [
      "/list-sessions",
      "Le compte de démo ne permet pas de gérer les sessions.",
      (headers) => auth.api.listSessions({ headers }),
    ],
    [
      "/revoke-session",
      "Le compte de démo ne permet pas de gérer les sessions.",
      (headers) => auth.api.revokeSession({ body: { token: "un-token" }, headers }),
    ],
    [
      "/revoke-sessions",
      "Le compte de démo ne permet pas de gérer les sessions.",
      (headers) => auth.api.revokeSessions({ headers }),
    ],
    [
      "/revoke-other-sessions",
      "Le compte de démo ne permet pas de gérer les sessions.",
      (headers) => auth.api.revokeOtherSessions({ headers }),
    ],
  ];

  it.each(RESTRICTED_CALLS)(
    "refuse %s au compte de démo, sans rien modifier",
    async (_path, message, call) => {
      const headers = await createDemoAccountAndSignIn();
      const accountBefore = structuredClone(db.account);
      const sessionsBefore = db.session.length;

      const error = await catchAPIError(call(headers));

      expect(error.status).toBe("FORBIDDEN");
      expect(error.body?.message).toBe(message);
      expect(db.user).toHaveLength(1);
      expect(db.account).toEqual(accountBefore);
      expect(db.session).toHaveLength(sessionsBefore);
    },
  );

  // Le hook de auth.ts passe avant celui du plugin bearer : la session doit y être relue avec
  // le jeton, sinon l'appli mobile contournerait ces refus.
  it.each(RESTRICTED_CALLS)(
    "refuse %s au compte de démo connecté par jeton, sans rien modifier",
    async (_path, message, call) => {
      const headers = await createDemoAccountAndSignIn("bearer");
      const accountBefore = structuredClone(db.account);
      const sessionsBefore = db.session.length;

      const error = await catchAPIError(call(headers));

      expect(error.status).toBe("FORBIDDEN");
      expect(error.body?.message).toBe(message);
      expect(db.user).toHaveLength(1);
      expect(db.account).toEqual(accountBefore);
      expect(db.session).toHaveLength(sessionsBefore);
    },
  );

  it.each(["/change-password", "/delete-user"])(
    "refuse %s au compte de démo avant de compter une tentative",
    async (path) => {
      const headers = await createDemoAccountAndSignIn();
      consumeRateLimit.mockClear();
      const call = RESTRICTED_CALLS.find(([restrictedPath]) => restrictedPath === path)?.[2];

      await catchAPIError(call?.(headers) ?? Promise.resolve());

      expect(consumeRateLimit).not.toHaveBeenCalled();
    },
  );

  it("laisse un compte ordinaire lister et révoquer ses sessions", async () => {
    const headers = await signUpPlayer();
    await auth.api.signInEmail({ body: { email: "joueur@example.com", password: PASSWORD } });

    const sessions = await auth.api.listSessions({ headers });
    expect(sessions).toHaveLength(2);
    await auth.api.revokeOtherSessions({ headers });
    expect(db.session).toHaveLength(1);
    await auth.api.revokeSessions({ headers });
    expect(db.session).toHaveLength(0);
  });

  it("laisse un compte ordinaire révoquer une session précise", async () => {
    const headers = await signUpPlayer();
    const other = await auth.api.signInEmail({
      body: { email: "joueur@example.com", password: PASSWORD },
    });

    await auth.api.revokeSession({ body: { token: other.token }, headers });

    expect(db.session).toHaveLength(1);
  });

  it("laisse un compte ordinaire changer son mot de passe et supprimer son compte", async () => {
    const headers = await signUpPlayer();

    // Sans revokeOtherSessions, la session d'origine reste valide pour la suppression.
    await auth.api.changePassword({
      body: { currentPassword: PASSWORD, newPassword: "nouveau-motdepasse" },
      headers,
    });
    await auth.api.deleteUser({ body: { password: "nouveau-motdepasse" }, headers });

    expect(db.user).toHaveLength(0);
  });

  it("laisse le compte de démo se connecter et lire sa session", async () => {
    const headers = await createDemoAccountAndSignIn();

    const session = await auth.api.getSession({ headers });

    expect(session?.user.username).toBe("demo");
  });

  it.each(["Demo", "demo", "DEMO", "Moussa_23", "tom_fadeaway"])(
    "refuse l'inscription avec le pseudo de démo %s",
    async (username) => {
      const error = await catchAPIError(
        auth.api.signUpEmail({
          body: { name: username, username, email: "joueur@example.com", password: PASSWORD },
        }),
      );

      expect(error.status).toBe("BAD_REQUEST");
      expect(error.body?.message).toBe("Ce pseudo est déjà pris.");
      expect(db.user).toHaveLength(0);
    },
  );

  it.each(["demo@demo.invalid", "Demo@Demo.Invalid", "clara_hoops@demo.invalid"])(
    "refuse l'inscription avec l'e-mail de démo %s",
    async (email) => {
      const error = await catchAPIError(
        auth.api.signUpEmail({
          body: { name: "Joueur_1", username: "Joueur_1", email, password: PASSWORD },
        }),
      );

      expect(error.status).toBe("BAD_REQUEST");
      expect(error.body?.message).toBe("Un compte existe déjà avec cet e-mail.");
      expect(db.user).toHaveLength(0);
    },
  );

  it.each([
    ["un pseudo proche", { username: "Demo_Fan", email: "fan@example.com" }],
    ["un e-mail d'un autre domaine", { username: "Joueur_2", email: "demo@demo.com" }],
  ])("accepte l'inscription avec %s", async (_description, { username, email }) => {
    await auth.api.signUpEmail({ body: { name: username, username, email, password: PASSWORD } });

    expect(db.user).toHaveLength(1);
  });
});

describe("jeton de l'appli mobile (plugin bearer)", () => {
  const DEVICE_ID = "0b6f3c2e-8d4a-4f1b-9c7e-2a5d8e1f4b3c";

  beforeEach(() => {
    for (const rows of Object.values(db)) {
      rows.length = 0;
    }
    consumeRateLimit.mockReset().mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });
  });

  async function signUp(username: string, email: string): Promise<Headers> {
    const { headers } = await auth.api.signUpEmail({
      body: { name: username, username, email, password: PASSWORD },
      returnHeaders: true,
    });
    return headers;
  }

  // Requête HTTP comme celle de l'appli : adresse IP du Mac, ni cookie ni en-tête Origin.
  function mobileRequest(path: string, init: RequestInit = {}): Request {
    return new Request(`http://192.168.1.20:3000/api/auth${path}`, init);
  }

  it("renvoie un jeton signé dans set-auth-token à la connexion", async () => {
    await signUp("Joueur_1", "joueur@example.com");

    const { headers, response } = await auth.api.signInUsername({
      body: { username: "Joueur_1", password: PASSWORD },
      returnHeaders: true,
    });

    // Jeton de la table session, suivi d'un point et de sa signature HMAC.
    const signed = headers.get("set-auth-token");
    expect(signed?.startsWith(`${String(response?.token)}.`)).toBe(true);
    expect(signed?.length).toBeGreaterThan(String(response?.token).length + 1);
  });

  it("reconnaît le joueur par son jeton comme par son cookie", async () => {
    const signUpHeaders = await signUp("Joueur_1", "joueur@example.com");

    const byBearer = await auth.api.getSession({ headers: bearerHeadersFrom(signUpHeaders) });
    const byCookie = await auth.api.getSession({ headers: cookieHeadersFrom(signUpHeaders) });

    expect(byBearer?.user.username).toBe("joueur_1");
    expect(byBearer?.session.id).toBe(byCookie?.session.id);
  });

  it("refuse le jeton brut de la table session, sans signature", async () => {
    await signUp("Joueur_1", "joueur@example.com");
    const { token } = await auth.api.signInEmail({
      body: { email: "joueur@example.com", password: PASSWORD },
    });

    const session = await auth.api.getSession({
      headers: new Headers({ authorization: `Bearer ${token}` }),
    });

    expect(session).toBeNull();
  });

  it("refuse un jeton dont la signature a été modifiée", async () => {
    const token = (await signUp("Joueur_1", "joueur@example.com")).get("set-auth-token");
    const [value] = String(token).split(".");

    const session = await auth.api.getSession({
      headers: new Headers({ authorization: `Bearer ${String(value)}.signature-inventee` }),
    });

    expect(session).toBeNull();
  });

  it("donne la priorité au jeton quand un cookie de session est aussi envoyé", async () => {
    const first = await signUp("Joueur_1", "joueur1@example.com");
    const second = await signUp("Joueur_2", "joueur2@example.com");
    const headers = cookieHeadersFrom(first);
    headers.set("authorization", String(bearerHeadersFrom(second).get("authorization")));

    const session = await auth.api.getSession({ headers });

    expect(session?.user.username).toBe("joueur_2");
  });

  it("garde le cookie quand le jeton envoyé avec lui est invalide", async () => {
    const headers = cookieHeadersFrom(await signUp("Joueur_1", "joueur@example.com"));
    headers.set("authorization", "Bearer faux.jeton");

    const session = await auth.api.getSession({ headers });

    expect(session?.user.username).toBe("joueur_1");
  });

  it("compte une tentative de changement de mot de passe par jeton avec l'id du joueur", async () => {
    const headers = bearerHeadersFrom(await signUp("Joueur_1", "joueur@example.com"));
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

  it("compte la connexion avec l'id d'appareil de l'en-tête x-device-id", async () => {
    await signUp("Joueur_1", "joueur@example.com");
    consumeRateLimit.mockClear();

    await auth.api.signInUsername({
      body: { username: "Joueur_1", password: PASSWORD },
      headers: new Headers({ "x-device-id": DEVICE_ID }),
    });

    expect(consumeRateLimit).toHaveBeenCalledWith(
      expect.anything(),
      `rl:device:${DEVICE_ID}:sign-in`,
      5 * 60_000,
      5,
    );
  });

  it("déconnecte par POST /sign-out avec le jeton, sans cookie ni Origin", async () => {
    const headers = bearerHeadersFrom(await signUp("Joueur_1", "joueur@example.com"));
    expect(db.session).toHaveLength(1);

    const response = await auth.handler(mobileRequest("/sign-out", { method: "POST", headers }));

    expect(response.status).toBe(200);
    expect(db.session).toHaveLength(0);
    expect(await auth.api.getSession({ headers })).toBeNull();
  });

  it("lit la session par GET /get-session avec le jeton", async () => {
    const headers = bearerHeadersFrom(await signUp("Joueur_1", "joueur@example.com"));

    const response = await auth.handler(mobileRequest("/get-session", { headers }));

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ user: { username: "joueur_1" } });
  });

  it("garde le jeton pour les routes mobiles, qui le lisent avec returnHeaders", async () => {
    await signUp("Joueur_1", "joueur@example.com");

    const headers = await signInWithIdentifier("Joueur_1", PASSWORD, new Headers());

    const session = await auth.api.getSession({ headers: bearerHeadersFrom(headers) });
    expect(session?.user.username).toBe("joueur_1");
  });

  it("ne renvoie pas set-auth-token au navigateur à la connexion par la route HTTP", async () => {
    await signUp("Joueur_1", "joueur@example.com");
    const signIn = (): Request =>
      new Request("http://localhost:3000/api/auth/sign-in/username", {
        method: "POST",
        headers: { "content-type": "application/json", origin: "http://localhost:3000" },
        body: JSON.stringify({ username: "Joueur_1", password: PASSWORD }),
      });
    // Sans la route, Better Auth expose bien le jeton : le test vérifie ce qu'elle retire.
    expect((await auth.handler(signIn())).headers.has("set-auth-token")).toBe(true);

    const response = await POST(signIn());

    expect(response.status).toBe(200);
    expect(response.headers.has("set-auth-token")).toBe(false);
    expect(response.headers.has("access-control-expose-headers")).toBe(false);
    expect(
      response.headers
        .getSetCookie()
        .some((cookie) => cookie.startsWith("better-auth.session_token=")),
    ).toBe(true);
    expect(await response.json()).toMatchObject({ user: { username: "joueur_1" } });
  });

  it("ne renvoie pas set-auth-token par GET /get-session sur la route HTTP", async () => {
    const headers = bearerHeadersFrom(await signUp("Joueur_1", "joueur@example.com"));
    const getSession = (): Request =>
      new Request("http://localhost:3000/api/auth/get-session", { headers });
    // Session proche de son expiration : get-session la prolonge et repose le cookie, ce qui
    // déclenche set-auth-token.
    const expireSoon = (): void => {
      Object.assign(db.session[0] ?? {}, { expiresAt: new Date(Date.now() + 60 * 60_000) });
    };
    expireSoon();
    expect((await auth.handler(getSession())).headers.has("set-auth-token")).toBe(true);
    expireSoon();

    const response = await GET(getSession());

    expect(response.status).toBe(200);
    expect(response.headers.getSetCookie()).not.toHaveLength(0);
    expect(response.headers.has("set-auth-token")).toBe(false);
    expect(response.headers.has("access-control-expose-headers")).toBe(false);
    expect(await response.json()).toMatchObject({ user: { username: "joueur_1" } });
  });

  it("refuse /change-password au compte de démo par une requête HTTP avec jeton", async () => {
    const now = new Date();
    db.user.push({
      id: "demo-user-id",
      name: "Demo",
      email: "demo@demo.invalid",
      emailVerified: false,
      username: "demo",
      displayUsername: "Demo",
      createdAt: now,
      updatedAt: now,
    });
    db.account.push({
      id: "demo-account-id",
      accountId: "demo-user-id",
      providerId: "credential",
      userId: "demo-user-id",
      password: await hashPassword(PASSWORD),
      createdAt: now,
      updatedAt: now,
    });
    const { headers: responseHeaders } = await auth.api.signInUsername({
      body: { username: "Demo", password: PASSWORD },
      returnHeaders: true,
    });
    const headers = bearerHeadersFrom(responseHeaders);
    headers.set("content-type", "application/json");

    const response = await auth.handler(
      mobileRequest("/change-password", {
        method: "POST",
        headers,
        body: JSON.stringify({ currentPassword: PASSWORD, newPassword: "nouveau-motdepasse" }),
      }),
    );

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({
      message: "Le compte de démo ne permet pas de changer le mot de passe.",
    });
  });
});
