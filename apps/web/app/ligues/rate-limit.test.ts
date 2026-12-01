import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  consumeJoinLeagueAttempt,
  getJoinLeagueRateLimitKey,
  JOIN_LEAGUE_LIMIT,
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
const USER_ID = "user-1";

describe("JOIN_LEAGUE_LIMIT", () => {
  it("autorise 10 essais en 15 minutes", () => {
    expect(JOIN_LEAGUE_LIMIT).toEqual({ windowMs: 15 * MINUTE, max: 10 });
  });
});

describe("getJoinLeagueRateLimitKey", () => {
  it("construit une clé par joueur", () => {
    expect(getJoinLeagueRateLimitKey(USER_ID)).toBe("rl:user:user-1:join-league");
  });
});

describe("consumeJoinLeagueAttempt", () => {
  beforeEach(() => {
    consumeRateLimit.mockReset();
  });

  it("renvoie null quand l'essai est autorisé", async () => {
    consumeRateLimit.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });

    await expect(consumeJoinLeagueAttempt(USER_ID)).resolves.toBeNull();
    expect(consumeRateLimit).toHaveBeenCalledWith(
      expect.anything(),
      "rl:user:user-1:join-league",
      15 * MINUTE,
      10,
    );
  });

  it("renvoie le message de limite quand l'essai est refusé", async () => {
    consumeRateLimit.mockResolvedValue({ allowed: false, retryAfterSeconds: 240 });

    await expect(consumeJoinLeagueAttempt(USER_ID)).resolves.toBe(
      "Trop de tentatives. Nouvel essai possible dans 4 minutes.",
    );
  });

  it("propage l'erreur si la base est indisponible", async () => {
    consumeRateLimit.mockRejectedValue(new Error("connexion refusée"));

    await expect(consumeJoinLeagueAttempt(USER_ID)).rejects.toThrow("connexion refusée");
  });
});
