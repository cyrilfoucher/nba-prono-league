import { createHash } from "node:crypto";

import type { BetterAuthOptions } from "better-auth";
import { isAPIError, type APIError } from "better-auth/api";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { TOO_MANY_ATTEMPTS_CODE } from "./error-messages";
import {
  DEVICE_COOKIE,
  DEVICE_ID_HEADER,
  enforceRateLimit,
  getRateLimitCounters,
  getTooManyAttemptsMessage,
  isDeviceId,
  type SessionUserIdReader,
} from "./rate-limit";

const consumeRateLimit = vi.hoisted(() =>
  vi.fn<
    (
      db: unknown,
      key: string,
      windowMs: number,
      max: number,
    ) => Promise<{ allowed: boolean; retryAfterSeconds: number }>
  >(),
);

// Le vrai client Prisma n'est jamais chargé : aucune connexion à Neon.
vi.mock("@repo/db", () => ({ prisma: {}, consumeRateLimit }));

const MINUTE = 60_000;
const DEVICE_ID = "0b6f3c2e-8d4a-4f1b-9c7e-2a5d8e1f4b3c";
const OTHER_ID = "7e1d2c3b-4a5f-4e6d-8c7b-9a0f1e2d3c4b";
const IP = "203.0.113.7";

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

const EMAIL_KEY = `rl:identifier:${sha256("cyril@example.com")}:sign-in`;
const USER_ID = "Xk3vQ9pL2mN7rT4wY8zA1bC6dE5fG0hJ";

const noSession: SessionUserIdReader = () => Promise.resolve(null);
const signedIn: SessionUserIdReader = () => Promise.resolve(USER_ID);

interface FakeCtxOptions {
  path?: string;
  body?: unknown;
  headers?: Headers;
  cookies?: Record<string, string>;
  options?: BetterAuthOptions;
}

function createCtx({
  path = "/sign-in/email",
  body = { email: "Cyril@Example.com", password: "motdepasse-solide" },
  headers = new Headers({ "x-forwarded-for": IP }),
  cookies = { [DEVICE_COOKIE]: DEVICE_ID },
  options = {},
}: FakeCtxOptions = {}) {
  return {
    path,
    body,
    headers,
    getCookie: (key: string) => cookies[key] ?? null,
    context: { options },
  };
}

type Ctx = ReturnType<typeof createCtx>;

function countersOf(ctx: Ctx, readSessionUserId: SessionUserIdReader = noSession) {
  return getRateLimitCounters(ctx, readSessionUserId);
}

async function keysOf(
  ctx: Ctx,
  readSessionUserId: SessionUserIdReader = noSession,
): Promise<string[]> {
  return (await countersOf(ctx, readSessionUserId)).map((c) => c.key);
}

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

describe("getTooManyAttemptsMessage", () => {
  it("parle de quelques secondes sous une minute", () => {
    expect(getTooManyAttemptsMessage(1)).toBe(
      "Trop de tentatives. Nouvel essai possible dans quelques secondes.",
    );
    expect(getTooManyAttemptsMessage(59)).toBe(
      "Trop de tentatives. Nouvel essai possible dans quelques secondes.",
    );
  });

  it("écrit « 1 minute » au singulier pour 60 secondes", () => {
    expect(getTooManyAttemptsMessage(60)).toBe(
      "Trop de tentatives. Nouvel essai possible dans 1 minute.",
    );
  });

  it("arrondit à la minute supérieure : 61 secondes donnent 2 minutes", () => {
    expect(getTooManyAttemptsMessage(61)).toBe(
      "Trop de tentatives. Nouvel essai possible dans 2 minutes.",
    );
  });

  it("écrit « 4 minutes » au pluriel pour 240 secondes", () => {
    expect(getTooManyAttemptsMessage(240)).toBe(
      "Trop de tentatives. Nouvel essai possible dans 4 minutes.",
    );
  });
});

describe("isDeviceId", () => {
  it("accepte un UUID généré par crypto.randomUUID", () => {
    expect(isDeviceId(crypto.randomUUID())).toBe(true);
  });

  it.each([null, undefined, "", "pas-un-uuid", DEVICE_ID.toUpperCase(), `${DEVICE_ID} `])(
    "refuse %j",
    (value) => {
      expect(isDeviceId(value)).toBe(false);
    },
  );
});

describe("getRateLimitCounters", () => {
  it("ne renvoie aucun compteur pour un chemin non limité", async () => {
    expect(await countersOf(createCtx({ path: "/sign-out" }))).toEqual([]);
  });

  it("renvoie les compteurs appareil, IP et identifiant pour une connexion par e-mail", async () => {
    expect(await countersOf(createCtx())).toEqual([
      { key: `rl:device:${DEVICE_ID}:sign-in`, windowMs: 5 * MINUTE, max: 5 },
      { key: `rl:ip:${IP}:sign-in`, windowMs: 15 * MINUTE, max: 20 },
      { key: EMAIL_KEY, windowMs: 15 * MINUTE, max: 10 },
    ]);
  });

  it("construit la clé identifiant à partir du pseudo pour une connexion par pseudo", async () => {
    const keys = await keysOf(
      createCtx({
        path: "/sign-in/username",
        body: { username: "  CyrilF  ", password: "motdepasse-solide" },
      }),
    );

    expect(keys).toContain(`rl:identifier:${sha256("cyrilf")}:sign-in`);
  });

  it("lit le champ fixé par le chemin, même si le body contient l'autre champ", async () => {
    const usernameKeys = await keysOf(
      createCtx({
        path: "/sign-in/username",
        body: { username: "CyrilF", email: "au-hasard@example.com", password: "x" },
      }),
    );
    const emailKeys = await keysOf(
      createCtx({ body: { email: "Cyril@Example.com", username: "autre", password: "x" } }),
    );

    expect(usernameKeys).toContain(`rl:identifier:${sha256("cyrilf")}:sign-in`);
    expect(emailKeys).toContain(EMAIL_KEY);
  });

  it("ne lit pas la session pour une connexion : la clé vient du body", async () => {
    const readSessionUserId = vi.fn<SessionUserIdReader>(signedIn);

    const keys = await keysOf(createCtx(), readSessionUserId);

    expect(readSessionUserId).not.toHaveBeenCalled();
    expect(keys).toContain(EMAIL_KEY);
  });

  it("ne crée pas de compteur identifiant à l'inscription", async () => {
    expect(await countersOf(createCtx({ path: "/sign-up/email" }))).toEqual([
      { key: `rl:device:${DEVICE_ID}:sign-up`, windowMs: 60 * MINUTE, max: 3 },
      { key: `rl:ip:${IP}:sign-up`, windowMs: 60 * MINUTE, max: 10 },
    ]);
  });

  it.each(["/change-password", "/delete-user"])(
    "renvoie les compteurs password-check avec l'id du joueur connecté pour %s",
    async (path) => {
      const counters = await countersOf(
        createCtx({ path, body: { password: "motdepasse-solide" } }),
        signedIn,
      );

      expect(counters).toEqual([
        { key: `rl:device:${DEVICE_ID}:password-check`, windowMs: 5 * MINUTE, max: 5 },
        { key: `rl:ip:${IP}:password-check`, windowMs: 15 * MINUTE, max: 20 },
        { key: `rl:identifier:${USER_ID}:password-check`, windowMs: 15 * MINUTE, max: 10 },
      ]);
    },
  );

  it.each(["/change-password", "/delete-user"])(
    "saute le compteur identifiant sans session pour %s",
    async (path) => {
      expect(await keysOf(createCtx({ path }), noSession)).toEqual([
        `rl:device:${DEVICE_ID}:password-check`,
        `rl:ip:${IP}:password-check`,
      ]);
    },
  );

  it("ignore un email ou un pseudo du body quand la clé vient de la session", async () => {
    const keys = await keysOf(
      createCtx({
        path: "/delete-user",
        body: { email: "Cyril@Example.com", username: "CyrilF", password: "x" },
      }),
      noSession,
    );

    expect(keys.some((key) => key.startsWith("rl:identifier:"))).toBe(false);
  });

  it("saute le compteur appareil quand le cookie est absent", async () => {
    expect(await keysOf(createCtx({ cookies: {} }))).toEqual([`rl:ip:${IP}:sign-in`, EMAIL_KEY]);
  });

  it("hache l'identifiant : l'e-mail n'apparaît pas en clair et la clé a une longueur fixe", async () => {
    const keys = await keysOf(
      createCtx({ body: { email: `${"a".repeat(10_000)}@example.com`, password: "x" } }),
    );
    const identifierKey = keys.find((key) => key.startsWith("rl:identifier:"));

    expect(identifierKey).toMatch(/^rl:identifier:[0-9a-f]{64}:sign-in$/);
    expect(keys.join()).not.toContain("example.com");
  });

  it.each([
    ["texte libre", "pas-un-uuid"],
    ["trop long", "x".repeat(10_000)],
    ["en majuscules", "0B6F3C2E-8D4A-4F1B-9C7E-2A5D8E1F4B3C"],
  ])(
    "ignore un cookie d'appareil qui n'a pas la forme d'un UUID (%s)",
    async (_description, deviceId) => {
      const keys = await keysOf(createCtx({ cookies: { [DEVICE_COOKIE]: deviceId } }));

      expect(keys).toEqual([`rl:ip:${IP}:sign-in`, EMAIL_KEY]);
    },
  );

  it("lit l'id d'appareil de l'en-tête x-device-id quand le cookie est absent", async () => {
    const keys = await keysOf(
      createCtx({
        cookies: {},
        headers: new Headers({ "x-forwarded-for": IP, [DEVICE_ID_HEADER]: DEVICE_ID }),
      }),
    );

    expect(keys).toEqual([`rl:device:${DEVICE_ID}:sign-in`, `rl:ip:${IP}:sign-in`, EMAIL_KEY]);
  });

  it("préfère le cookie à l'en-tête quand les deux sont présents", async () => {
    const keys = await keysOf(
      createCtx({ headers: new Headers({ "x-forwarded-for": IP, [DEVICE_ID_HEADER]: OTHER_ID }) }),
    );

    expect(keys).toContain(`rl:device:${DEVICE_ID}:sign-in`);
    expect(keys.join()).not.toContain(OTHER_ID);
  });

  it("se rabat sur l'en-tête quand le cookie n'a pas la forme d'un UUID", async () => {
    const keys = await keysOf(
      createCtx({
        cookies: { [DEVICE_COOKIE]: "pas-un-uuid" },
        headers: new Headers({ "x-forwarded-for": IP, [DEVICE_ID_HEADER]: OTHER_ID }),
      }),
    );

    expect(keys).toContain(`rl:device:${OTHER_ID}:sign-in`);
  });

  it.each([
    ["texte libre", "pas-un-uuid"],
    ["trop long", "x".repeat(10_000)],
    ["en majuscules", "0B6F3C2E-8D4A-4F1B-9C7E-2A5D8E1F4B3C"],
  ])(
    "ignore un en-tête x-device-id qui n'a pas la forme d'un UUID (%s)",
    async (_description, deviceId) => {
      const keys = await keysOf(
        createCtx({
          cookies: {},
          headers: new Headers({ "x-forwarded-for": IP, [DEVICE_ID_HEADER]: deviceId }),
        }),
      );

      expect(keys).toEqual([`rl:ip:${IP}:sign-in`, EMAIL_KEY]);
    },
  );

  it("garde les mêmes seuils pour l'id d'appareil venu de l'en-tête", async () => {
    const counters = await countersOf(
      createCtx({
        cookies: {},
        headers: new Headers({ "x-forwarded-for": IP, [DEVICE_ID_HEADER]: DEVICE_ID }),
      }),
    );

    expect(counters[0]).toEqual({
      key: `rl:device:${DEVICE_ID}:sign-in`,
      windowMs: 5 * MINUTE,
      max: 5,
    });
  });

  it("saute le compteur identifiant quand le corps est absent ou l'e-mail vide", async () => {
    for (const body of [null, {}, { email: "   " }, { email: 42 }]) {
      const keys = await keysOf(createCtx({ body }));

      expect(keys).toEqual([`rl:device:${DEVICE_ID}:sign-in`, `rl:ip:${IP}:sign-in`]);
    }
  });

  it("se rabat sur 127.0.0.1 en test quand l'en-tête IP est invalide ou absent", async () => {
    // Comportement de getIP de better-auth en test ; en production, l'IP serait null.
    for (const headers of [new Headers(), new Headers({ "x-forwarded-for": "pas-une-ip" })]) {
      const keys = await keysOf(createCtx({ headers }));

      expect(keys).toContain("rl:ip:127.0.0.1:sign-in");
    }
  });

  it("saute le compteur IP quand le suivi des IP est désactivé", async () => {
    const keys = await keysOf(
      createCtx({ options: { advanced: { ipAddress: { disableIpTracking: true } } } }),
    );

    expect(keys).toEqual([`rl:device:${DEVICE_ID}:sign-in`, EMAIL_KEY]);
  });
});

describe("getRateLimitCounters pour le compte de démo", () => {
  const DEVICE_AND_IP = [
    { key: `rl:device:${DEVICE_ID}:sign-in`, windowMs: 5 * MINUTE, max: 5 },
    { key: `rl:ip:${IP}:sign-in`, windowMs: 15 * MINUTE, max: 20 },
  ];

  it.each(["Demo", "demo", "DEMO", "  Demo  "])(
    "garde les compteurs appareil et IP, sans compteur identifiant, pour le pseudo %j",
    async (username) => {
      const counters = await countersOf(
        createCtx({ path: "/sign-in/username", body: { username, password: "motdepasse-solide" } }),
      );

      expect(counters).toEqual(DEVICE_AND_IP);
    },
  );

  it.each(["demo@demo.invalid", "Demo@Demo.Invalid", " demo@demo.invalid "])(
    "garde les compteurs appareil et IP, sans compteur identifiant, pour l'e-mail %j",
    async (email) => {
      const counters = await countersOf(
        createCtx({ body: { email, password: "motdepasse-solide" } }),
      );

      expect(counters).toEqual(DEVICE_AND_IP);
    },
  );

  it.each([
    ["un pseudo proche", "/sign-in/username", { username: "Demo_Fan" }, "demo_fan"],
    ["un joueur fictif", "/sign-in/username", { username: "Moussa_23" }, "moussa_23"],
    ["un autre domaine", "/sign-in/email", { email: "demo@demo.com" }, "demo@demo.com"],
    [
      "un joueur fictif par e-mail",
      "/sign-in/email",
      { email: "moussa_23@demo.invalid" },
      "moussa_23@demo.invalid",
    ],
  ])(
    "garde le compteur identifiant pour %s",
    async (_description, path, identifier, normalized) => {
      const keys = await keysOf(createCtx({ path, body: { ...identifier, password: "x" } }));

      expect(keys).toEqual([
        `rl:device:${DEVICE_ID}:sign-in`,
        `rl:ip:${IP}:sign-in`,
        `rl:identifier:${sha256(normalized)}:sign-in`,
      ]);
    },
  );

  it("garde le compteur identifiant d'un joueur ordinaire", async () => {
    expect(await keysOf(createCtx())).toContain(EMAIL_KEY);
  });

  it("consomme seulement les compteurs appareil et IP pour une connexion à la démo", async () => {
    consumeRateLimit.mockReset().mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });

    await enforceRateLimit(
      createCtx({ path: "/sign-in/username", body: { username: "Demo", password: "x" } }),
      noSession,
    );

    expect(consumeRateLimit.mock.calls.map(([, key]) => key)).toEqual([
      `rl:device:${DEVICE_ID}:sign-in`,
      `rl:ip:${IP}:sign-in`,
    ]);
  });

  it("refuse encore la démo quand le compteur par appareil est dépassé", async () => {
    consumeRateLimit
      .mockReset()
      .mockResolvedValueOnce({ allowed: false, retryAfterSeconds: 240 })
      .mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });

    const error = await catchAPIError(
      enforceRateLimit(
        createCtx({ path: "/sign-in/username", body: { username: "Demo", password: "x" } }),
        noSession,
      ),
    );

    expect(error.status).toBe("TOO_MANY_REQUESTS");
    expect(error.body?.code).toBe(TOO_MANY_ATTEMPTS_CODE);
  });
});

describe("enforceRateLimit", () => {
  beforeEach(() => {
    consumeRateLimit.mockReset();
  });

  it("ne lève rien quand tous les compteurs autorisent la tentative", async () => {
    consumeRateLimit.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });

    await expect(enforceRateLimit(createCtx(), noSession)).resolves.toBeUndefined();
    expect(consumeRateLimit).toHaveBeenCalledTimes(3);
  });

  it("ne consomme rien pour un chemin non limité", async () => {
    await enforceRateLimit(createCtx({ path: "/sign-out" }), noSession);

    expect(consumeRateLimit).not.toHaveBeenCalled();
  });

  it("refuse avec le délai le plus long quand plusieurs compteurs sont dépassés", async () => {
    consumeRateLimit
      .mockResolvedValueOnce({ allowed: false, retryAfterSeconds: 30 })
      .mockResolvedValueOnce({ allowed: true, retryAfterSeconds: 0 })
      .mockResolvedValueOnce({ allowed: false, retryAfterSeconds: 240 });

    const error = await catchAPIError(enforceRateLimit(createCtx(), noSession));

    expect(error.status).toBe("TOO_MANY_REQUESTS");
    expect(error.body?.code).toBe(TOO_MANY_ATTEMPTS_CODE);
    expect(error.body?.message).toBe("Trop de tentatives. Nouvel essai possible dans 4 minutes.");
  });

  it("consomme tous les compteurs, même après un refus", async () => {
    consumeRateLimit
      .mockResolvedValueOnce({ allowed: false, retryAfterSeconds: 240 })
      .mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });

    await catchAPIError(enforceRateLimit(createCtx(), noSession));

    expect(
      consumeRateLimit.mock.calls.map(([, key, windowMs, max]) => [key, windowMs, max]),
    ).toEqual([
      [`rl:device:${DEVICE_ID}:sign-in`, 5 * MINUTE, 5],
      [`rl:ip:${IP}:sign-in`, 15 * MINUTE, 20],
      [EMAIL_KEY, 15 * MINUTE, 10],
    ]);
  });

  it("consomme les compteurs password-check, identifiant compris, pour /change-password", async () => {
    consumeRateLimit.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });

    await enforceRateLimit(createCtx({ path: "/change-password", body: {} }), signedIn);

    expect(consumeRateLimit.mock.calls.map(([, key]) => key)).toEqual([
      `rl:device:${DEVICE_ID}:password-check`,
      `rl:ip:${IP}:password-check`,
      `rl:identifier:${USER_ID}:password-check`,
    ]);
  });

  it("propage l'erreur si la base est indisponible", async () => {
    consumeRateLimit.mockRejectedValue(new Error("connexion refusée"));

    await expect(enforceRateLimit(createCtx(), noSession)).rejects.toThrow("connexion refusée");
  });
});
