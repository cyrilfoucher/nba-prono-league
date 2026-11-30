import { createHash } from "node:crypto";

import type { BetterAuthOptions } from "better-auth";
import { isAPIError, type APIError } from "better-auth/api";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { TOO_MANY_ATTEMPTS_CODE } from "./error-messages";
import {
  DEVICE_COOKIE,
  enforceRateLimit,
  getRateLimitCounters,
  getTooManyAttemptsMessage,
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
const IP = "203.0.113.7";

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

const EMAIL_KEY = `rl:identifier:${sha256("cyril@example.com")}:sign-in`;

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

describe("getRateLimitCounters", () => {
  it("ne renvoie aucun compteur pour un chemin non limité", () => {
    expect(getRateLimitCounters(createCtx({ path: "/sign-out" }))).toEqual([]);
  });

  it("renvoie les compteurs appareil, IP et identifiant pour une connexion par e-mail", () => {
    expect(getRateLimitCounters(createCtx())).toEqual([
      { key: `rl:device:${DEVICE_ID}:sign-in`, windowMs: 5 * MINUTE, max: 5 },
      { key: `rl:ip:${IP}:sign-in`, windowMs: 15 * MINUTE, max: 20 },
      { key: EMAIL_KEY, windowMs: 15 * MINUTE, max: 10 },
    ]);
  });

  it("construit la clé identifiant à partir du pseudo pour une connexion par pseudo", () => {
    const counters = getRateLimitCounters(
      createCtx({
        path: "/sign-in/username",
        body: { username: "  CyrilF  ", password: "motdepasse-solide" },
      }),
    );

    expect(counters.map((c) => c.key)).toContain(`rl:identifier:${sha256("cyrilf")}:sign-in`);
  });

  it("lit le champ fixé par le chemin, même si le body contient l'autre champ", () => {
    const usernameKeys = getRateLimitCounters(
      createCtx({
        path: "/sign-in/username",
        body: { username: "CyrilF", email: "au-hasard@example.com", password: "x" },
      }),
    ).map((c) => c.key);
    const emailKeys = getRateLimitCounters(
      createCtx({ body: { email: "Cyril@Example.com", username: "autre", password: "x" } }),
    ).map((c) => c.key);

    expect(usernameKeys).toContain(`rl:identifier:${sha256("cyrilf")}:sign-in`);
    expect(emailKeys).toContain(EMAIL_KEY);
  });

  it("ne crée pas de compteur identifiant à l'inscription", () => {
    expect(getRateLimitCounters(createCtx({ path: "/sign-up/email" }))).toEqual([
      { key: `rl:device:${DEVICE_ID}:sign-up`, windowMs: 60 * MINUTE, max: 3 },
      { key: `rl:ip:${IP}:sign-up`, windowMs: 60 * MINUTE, max: 10 },
    ]);
  });

  it("saute le compteur appareil quand le cookie est absent", () => {
    const keys = getRateLimitCounters(createCtx({ cookies: {} })).map((c) => c.key);

    expect(keys).toEqual([`rl:ip:${IP}:sign-in`, EMAIL_KEY]);
  });

  it("hache l'identifiant : l'e-mail n'apparaît pas en clair et la clé a une longueur fixe", () => {
    const keys = getRateLimitCounters(
      createCtx({ body: { email: `${"a".repeat(10_000)}@example.com`, password: "x" } }),
    ).map((c) => c.key);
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
    (_description, deviceId) => {
      const keys = getRateLimitCounters(createCtx({ cookies: { [DEVICE_COOKIE]: deviceId } })).map(
        (c) => c.key,
      );

      expect(keys).toEqual([`rl:ip:${IP}:sign-in`, EMAIL_KEY]);
    },
  );

  it("saute le compteur identifiant quand le corps est absent ou l'e-mail vide", () => {
    for (const body of [null, {}, { email: "   " }, { email: 42 }]) {
      const keys = getRateLimitCounters(createCtx({ body })).map((c) => c.key);

      expect(keys).toEqual([`rl:device:${DEVICE_ID}:sign-in`, `rl:ip:${IP}:sign-in`]);
    }
  });

  it("se rabat sur 127.0.0.1 en test quand l'en-tête IP est invalide ou absent", () => {
    // Comportement de getIP de better-auth en test ; en production, l'IP serait null.
    for (const headers of [new Headers(), new Headers({ "x-forwarded-for": "pas-une-ip" })]) {
      const keys = getRateLimitCounters(createCtx({ headers })).map((c) => c.key);

      expect(keys).toContain("rl:ip:127.0.0.1:sign-in");
    }
  });

  it("saute le compteur IP quand le suivi des IP est désactivé", () => {
    const keys = getRateLimitCounters(
      createCtx({ options: { advanced: { ipAddress: { disableIpTracking: true } } } }),
    ).map((c) => c.key);

    expect(keys).toEqual([`rl:device:${DEVICE_ID}:sign-in`, EMAIL_KEY]);
  });
});

describe("enforceRateLimit", () => {
  beforeEach(() => {
    consumeRateLimit.mockReset();
  });

  it("ne lève rien quand tous les compteurs autorisent la tentative", async () => {
    consumeRateLimit.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });

    await expect(enforceRateLimit(createCtx())).resolves.toBeUndefined();
    expect(consumeRateLimit).toHaveBeenCalledTimes(3);
  });

  it("ne consomme rien pour un chemin non limité", async () => {
    await enforceRateLimit(createCtx({ path: "/sign-out" }));

    expect(consumeRateLimit).not.toHaveBeenCalled();
  });

  it("refuse avec le délai le plus long quand plusieurs compteurs sont dépassés", async () => {
    consumeRateLimit
      .mockResolvedValueOnce({ allowed: false, retryAfterSeconds: 30 })
      .mockResolvedValueOnce({ allowed: true, retryAfterSeconds: 0 })
      .mockResolvedValueOnce({ allowed: false, retryAfterSeconds: 240 });

    const error = await catchAPIError(enforceRateLimit(createCtx()));

    expect(error.status).toBe("TOO_MANY_REQUESTS");
    expect(error.body?.code).toBe(TOO_MANY_ATTEMPTS_CODE);
    expect(error.body?.message).toBe("Trop de tentatives. Nouvel essai possible dans 4 minutes.");
  });

  it("consomme tous les compteurs, même après un refus", async () => {
    consumeRateLimit
      .mockResolvedValueOnce({ allowed: false, retryAfterSeconds: 240 })
      .mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });

    await catchAPIError(enforceRateLimit(createCtx()));

    expect(
      consumeRateLimit.mock.calls.map(([, key, windowMs, max]) => [key, windowMs, max]),
    ).toEqual([
      [`rl:device:${DEVICE_ID}:sign-in`, 5 * MINUTE, 5],
      [`rl:ip:${IP}:sign-in`, 15 * MINUTE, 20],
      [EMAIL_KEY, 15 * MINUTE, 10],
    ]);
  });

  it("propage l'erreur si la base est indisponible", async () => {
    consumeRateLimit.mockRejectedValue(new Error("connexion refusée"));

    await expect(enforceRateLimit(createCtx())).rejects.toThrow("connexion refusée");
  });
});
