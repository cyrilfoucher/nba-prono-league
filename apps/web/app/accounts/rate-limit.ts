import { createHash } from "node:crypto";

import { consumeRateLimit, prisma } from "@repo/db";
import type { BetterAuthOptions } from "better-auth";
import { APIError, getIP } from "better-auth/api";

import { TOO_MANY_ATTEMPTS_CODE } from "./error-messages";

export const DEVICE_COOKIE = "device_id";

const MINUTE = 60_000;

interface Limit {
  windowMs: number;
  max: number;
}

// Raisons détaillées dans docs/decisions/0007-limite-des-tentatives-de-connexion.md.
const LIMITS = {
  "sign-in": {
    device: { windowMs: 5 * MINUTE, max: 5 },
    ip: { windowMs: 15 * MINUTE, max: 20 },
    identifier: { windowMs: 15 * MINUTE, max: 10 },
  },
  "sign-up": {
    device: { windowMs: 60 * MINUTE, max: 3 },
    ip: { windowMs: 60 * MINUTE, max: 10 },
  },
} satisfies Record<string, Record<string, Limit>>;

type Action = keyof typeof LIMITS;

interface RateLimitedPath {
  action: Action;
  // Le champ est fixé par le chemin : sinon un champ ajouté au body (un « email » envoyé
  // à /sign-in/username) changerait la clé à chaque essai.
  identifierField: "email" | "username";
}

const RULE_BY_PATH: Partial<Record<string, RateLimitedPath>> = {
  "/sign-in/email": { action: "sign-in", identifierField: "email" },
  "/sign-in/username": { action: "sign-in", identifierField: "username" },
  "/sign-up/email": { action: "sign-up", identifierField: "email" },
};

// Les chemins limités par enforceRateLimit, que le limiteur intégré doit ignorer.
export const RATE_LIMITED_PATHS = Object.keys(RULE_BY_PATH);

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

interface RateLimitContext {
  path: string;
  body: unknown;
  headers?: Headers;
  getCookie: (key: string) => string | null;
  context: { options: BetterAuthOptions };
}

interface Counter extends Limit {
  key: string;
}

// Haché : pas d'e-mail en clair dans la base, et une clé de longueur fixe même si le
// body, lu avant la validation, contient une valeur géante.
function readIdentifier(body: unknown, field: RateLimitedPath["identifierField"]): string | null {
  if (typeof body !== "object" || body === null || !(field in body)) {
    return null;
  }
  const value: unknown = Reflect.get(body, field);
  if (typeof value !== "string" || value.trim() === "") {
    return null;
  }
  return createHash("sha256").update(value.trim().toLowerCase()).digest("hex");
}

// Le cookie vient du client : une autre forme que celle posée par actions.ts est ignorée.
function readDeviceId(ctx: RateLimitContext): string | null {
  const deviceId = ctx.getCookie(DEVICE_COOKIE);
  return deviceId !== null && UUID_PATTERN.test(deviceId) ? deviceId : null;
}

export function getRateLimitCounters(ctx: RateLimitContext): Counter[] {
  const rule = RULE_BY_PATH[ctx.path];
  if (rule === undefined) {
    return [];
  }
  const { action } = rule;
  const limits: Partial<Record<"device" | "ip" | "identifier", Limit>> = LIMITS[action];
  // Une valeur absente (IP introuvable, cookie pas encore posé) saute son compteur :
  // un seau commun bloquerait tout le monde en même temps.
  const values = {
    device: readDeviceId(ctx),
    ip: getIP(ctx.headers ?? new Headers(), ctx.context.options),
    identifier: readIdentifier(ctx.body, rule.identifierField),
  };
  const counters: Counter[] = [];
  for (const kind of ["device", "ip", "identifier"] as const) {
    const limit = limits[kind];
    const value = values[kind];
    if (limit && value) {
      counters.push({ key: `rl:${kind}:${value}:${action}`, ...limit });
    }
  }
  return counters;
}

export function getTooManyAttemptsMessage(retryAfterSeconds: number): string {
  if (retryAfterSeconds < 60) {
    return "Trop de tentatives. Nouvel essai possible dans quelques secondes.";
  }
  const minutes = Math.ceil(retryAfterSeconds / 60);
  return `Trop de tentatives. Nouvel essai possible dans ${String(minutes)} minute${minutes > 1 ? "s" : ""}.`;
}

export async function enforceRateLimit(ctx: RateLimitContext): Promise<void> {
  let retryAfterSeconds = 0;
  for (const { key, windowMs, max } of getRateLimitCounters(ctx)) {
    const result = await consumeRateLimit(prisma, key, windowMs, max);
    if (!result.allowed) {
      retryAfterSeconds = Math.max(retryAfterSeconds, result.retryAfterSeconds);
    }
  }
  if (retryAfterSeconds > 0) {
    throw new APIError("TOO_MANY_REQUESTS", {
      code: TOO_MANY_ATTEMPTS_CODE,
      message: getTooManyAttemptsMessage(retryAfterSeconds),
    });
  }
}
