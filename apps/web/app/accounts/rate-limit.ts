import { createHash } from "node:crypto";

import { consumeRateLimit, prisma } from "@repo/db";
import type { BetterAuthOptions } from "better-auth";
import { APIError, getIP } from "better-auth/api";

import { isDemoSignInIdentifier } from "../demo/accounts";
import { TOO_MANY_ATTEMPTS_CODE } from "./error-messages";

export const DEVICE_COOKIE = "device_id";
// L'appli mobile n'a pas de cookie : elle envoie l'id d'appareil dans cet en-tête.
export const DEVICE_ID_HEADER = "x-device-id";

const MINUTE = 60_000;

interface Limit {
  windowMs: number;
  max: number;
}

// Raisons détaillées dans docs/decisions/0007-limite-des-tentatives-de-connexion.md
// et 0008-limite-changement-mot-de-passe-et-suppression.md.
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
  "password-check": {
    device: { windowMs: 5 * MINUTE, max: 5 },
    ip: { windowMs: 15 * MINUTE, max: 20 },
    identifier: { windowMs: 15 * MINUTE, max: 10 },
  },
} satisfies Record<string, Record<string, Limit>>;

type Action = keyof typeof LIMITS;

type BodyField = "email" | "username";

interface RateLimitedPath {
  action: Action;
  // La source est fixée par le chemin : sinon un champ ajouté au body (un « email » envoyé
  // à /sign-in/username) changerait la clé à chaque essai. « session » : id du joueur connecté.
  identifierSource: BodyField | "session";
}

const RULE_BY_PATH: Partial<Record<string, RateLimitedPath>> = {
  "/sign-in/email": { action: "sign-in", identifierSource: "email" },
  "/sign-in/username": { action: "sign-in", identifierSource: "username" },
  "/sign-up/email": { action: "sign-up", identifierSource: "email" },
  "/change-password": { action: "password-check", identifierSource: "session" },
  "/delete-user": { action: "password-check", identifierSource: "session" },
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

// Renvoie l'id du joueur connecté, ou null sans session valide.
export type SessionUserIdReader = () => Promise<string | null>;

// Haché : pas d'e-mail en clair dans la base, et une clé de longueur fixe même si le
// body, lu avant la validation, contient une valeur géante.
function readBodyIdentifier(body: unknown, field: BodyField): string | null {
  if (typeof body !== "object" || body === null || !(field in body)) {
    return null;
  }
  const value: unknown = Reflect.get(body, field);
  if (typeof value !== "string" || value.trim() === "") {
    return null;
  }
  const identifier = value.trim().toLowerCase();
  if (isDemoSignInIdentifier(identifier)) {
    return null;
  }
  return createHash("sha256").update(identifier).digest("hex");
}

// L'id vient du client : une autre forme que celle générée par le serveur (crypto.randomUUID)
// est ignorée.
export function isDeviceId(value: string | null | undefined): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

// Le cookie du site d'abord, puis l'en-tête de l'appli mobile.
function readDeviceId(ctx: RateLimitContext): string | null {
  const cookie = ctx.getCookie(DEVICE_COOKIE);
  if (isDeviceId(cookie)) {
    return cookie;
  }
  const header = ctx.headers?.get(DEVICE_ID_HEADER);
  return isDeviceId(header) ? header : null;
}

// L'id vient de la session lue en base, pas du client : opaque, de longueur bornée et sans
// donnée personnelle, il sert de clé tel quel.
async function readIdentifier(
  ctx: RateLimitContext,
  source: RateLimitedPath["identifierSource"],
  readSessionUserId: SessionUserIdReader,
): Promise<string | null> {
  return source === "session" ? readSessionUserId() : readBodyIdentifier(ctx.body, source);
}

export async function getRateLimitCounters(
  ctx: RateLimitContext,
  readSessionUserId: SessionUserIdReader,
): Promise<Counter[]> {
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
    identifier: await readIdentifier(ctx, rule.identifierSource, readSessionUserId),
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

export async function enforceRateLimit(
  ctx: RateLimitContext,
  readSessionUserId: SessionUserIdReader,
): Promise<void> {
  let retryAfterSeconds = 0;
  for (const { key, windowMs, max } of await getRateLimitCounters(ctx, readSessionUserId)) {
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
