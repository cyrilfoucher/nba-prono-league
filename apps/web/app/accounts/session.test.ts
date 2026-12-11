import { hashPassword } from "better-auth/crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { auth } from "./auth";
import { getCurrentUser } from "./session";

// Même base en mémoire que auth.test.ts ; les variables d'environnement sont factices.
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

// En-têtes de la requête en cours, choisis par chaque test.
const requestHeaders = vi.hoisted(() => ({ current: new Headers() }));

vi.mock("@repo/db", () => ({
  prisma: {},
  consumeRateLimit: () => Promise.resolve({ allowed: true, retryAfterSeconds: 0 }),
}));
vi.mock("better-auth/adapters/prisma", async () => {
  const { memoryAdapter } = await import("better-auth/adapters/memory");
  return { prismaAdapter: () => memoryAdapter(db) };
});
vi.mock("better-auth/next-js", () => ({ nextCookies: () => ({ id: "next-cookies" }) }));
vi.mock("next/headers", () => ({ headers: () => Promise.resolve(requestHeaders.current) }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));

const PASSWORD = "motdepasse-solide";

async function signUpPlayer(): Promise<Headers> {
  const { headers } = await auth.api.signUpEmail({
    body: {
      name: "Joueur_1",
      username: "Joueur_1",
      email: "joueur@example.com",
      password: PASSWORD,
    },
    returnHeaders: true,
  });
  return headers;
}

// Compte écrit dans la base comme le fait /api/demo/reset.
async function signInDemo(): Promise<Headers> {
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
  const { headers } = await auth.api.signInUsername({
    body: { username: "Demo", password: PASSWORD },
    returnHeaders: true,
  });
  return headers;
}

function asCookie(responseHeaders: Headers): Headers {
  const cookie = responseHeaders
    .getSetCookie()
    .map((setCookie) => setCookie.split(";")[0])
    .join("; ");
  return new Headers({ cookie });
}

function asBearer(responseHeaders: Headers): Headers {
  return new Headers({ authorization: `Bearer ${String(responseHeaders.get("set-auth-token"))}` });
}

afterAll(() => {
  vi.unstubAllEnvs();
});

describe("getCurrentUser", () => {
  beforeEach(() => {
    for (const rows of Object.values(db)) {
      rows.length = 0;
    }
    requestHeaders.current = new Headers();
  });

  it.each([
    ["cookie du site", asCookie],
    ["jeton de l'appli mobile", asBearer],
  ])("reconnaît le joueur par le %s", async (_description, toRequestHeaders) => {
    requestHeaders.current = toRequestHeaders(await signUpPlayer());

    const user = await getCurrentUser();

    expect(user).toEqual({ id: db.user[0]?.id, displayName: "Joueur_1", isDemo: false });
  });

  it("renvoie null sans cookie ni jeton", async () => {
    await signUpPlayer();

    expect(await getCurrentUser()).toBeNull();
  });

  it("renvoie null pour un jeton non signé", async () => {
    await signUpPlayer();
    requestHeaders.current = new Headers({
      authorization: `Bearer ${String(db.session[0]?.token)}`,
    });

    expect(await getCurrentUser()).toBeNull();
  });

  it("repère le compte de démo connecté par jeton", async () => {
    requestHeaders.current = asBearer(await signInDemo());

    expect(await getCurrentUser()).toMatchObject({ displayName: "Demo", isDemo: true });
  });
});
