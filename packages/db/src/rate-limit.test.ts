import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PrismaClient } from "./generated/prisma/client";
import { consumeRateLimit } from "./rate-limit";

const NOW = new Date("2026-11-30T15:00:00.000Z").getTime();
const KEY = "rl:device:abc:sign-in";
const WINDOW_MS = 5 * 60_000;
const MAX = 5;

interface CounterRow {
  count: number;
  windowStart: bigint;
}

function createFakeDb(rows: CounterRow[]) {
  const queryRaw = vi.fn<
    (strings: TemplateStringsArray, ...values: unknown[]) => Promise<CounterRow[]>
  >(() => Promise.resolve(rows));
  // consumeRateLimit n'utilise que $queryRaw : le reste de PrismaClient est inutile ici.
  const db = { $queryRaw: queryRaw } as unknown as PrismaClient;
  return { db, queryRaw };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("consumeRateLimit", () => {
  it("autorise la tentative tant que le compteur ne dépasse pas le maximum", async () => {
    const { db } = createFakeDb([{ count: MAX, windowStart: BigInt(NOW - 60_000) }]);

    const result = await consumeRateLimit(db, KEY, WINDOW_MS, MAX);

    expect(result).toEqual({ allowed: true, retryAfterSeconds: 0 });
  });

  it("autorise la première tentative d'une nouvelle clé", async () => {
    const { db } = createFakeDb([{ count: 1, windowStart: BigInt(NOW) }]);

    const result = await consumeRateLimit(db, KEY, WINDOW_MS, MAX);

    expect(result).toEqual({ allowed: true, retryAfterSeconds: 0 });
  });

  it("transmet à la requête la clé, l'instant présent et le début de la fenêtre", async () => {
    const { db, queryRaw } = createFakeDb([{ count: 1, windowStart: BigInt(NOW) }]);

    await consumeRateLimit(db, KEY, WINDOW_MS, MAX);

    expect(queryRaw).toHaveBeenCalledOnce();
    const values = queryRaw.mock.calls[0]?.slice(1) ?? [];
    expect(values).toContain(KEY);
    expect(values).toContain(BigInt(NOW));
    expect(values).toContain(BigInt(NOW - WINDOW_MS));
  });

  it("refuse au-delà du maximum et indique le temps restant jusqu'à la fin de la fenêtre", async () => {
    // Fenêtre ouverte il y a 100 s : il reste 300 - 100 = 200 s.
    const { db } = createFakeDb([{ count: MAX + 1, windowStart: BigInt(NOW - 100_000) }]);

    const result = await consumeRateLimit(db, KEY, WINDOW_MS, MAX);

    expect(result).toEqual({ allowed: false, retryAfterSeconds: 200 });
  });

  it("arrondit le temps restant à la seconde supérieure", async () => {
    // Il reste 199,5 s : on annonce 200 s plutôt que de laisser réessayer trop tôt.
    const { db } = createFakeDb([{ count: MAX + 1, windowStart: BigInt(NOW - 100_500) }]);

    const result = await consumeRateLimit(db, KEY, WINDOW_MS, MAX);

    expect(result).toEqual({ allowed: false, retryAfterSeconds: 200 });
  });

  it("annonce au moins 1 seconde même si la fenêtre se termine maintenant", async () => {
    const { db } = createFakeDb([{ count: MAX + 1, windowStart: BigInt(NOW - WINDOW_MS) }]);

    const result = await consumeRateLimit(db, KEY, WINDOW_MS, MAX);

    expect(result).toEqual({ allowed: false, retryAfterSeconds: 1 });
  });

  it("lève une erreur si la requête ne renvoie aucune ligne", async () => {
    const { db } = createFakeDb([]);

    await expect(consumeRateLimit(db, KEY, WINDOW_MS, MAX)).rejects.toThrow(KEY);
  });

  it("propage l'erreur si la base est indisponible", async () => {
    const { db, queryRaw } = createFakeDb([]);
    queryRaw.mockRejectedValueOnce(new Error("connexion refusée"));

    await expect(consumeRateLimit(db, KEY, WINDOW_MS, MAX)).rejects.toThrow("connexion refusée");
  });
});
