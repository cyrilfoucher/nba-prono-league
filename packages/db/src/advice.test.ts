import { readFileSync } from "node:fs";

import { fetchGamesByDates, type Game, type GameAdvice } from "@repo/core";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { getGamesNeedingAdvice, saveGameAdvice } from "./advice";
import { Prisma, type PrismaClient } from "./generated/prisma/client";

const NOW = new Date("2026-11-22T12:00:00.000Z");

const ADVICE: GameAdvice = {
  winner: "home",
  confidence: "medium",
  explanation: "Atlanta a gagné 7 de ses 10 derniers matchs et reste solide à domicile.",
};

let games: Game[];

beforeAll(async () => {
  const raw = readFileSync(
    new URL("../../core/src/balldontlie/fixtures/games-2026-11-22.json", import.meta.url),
    "utf8",
  );
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.resolve(new Response(raw, { status: 200 }))),
  );
  try {
    games = await fetchGamesByDates(["2026-11-22"], "test-api-key");
  } finally {
    vi.unstubAllGlobals();
  }
});

function createFakeReadDb(rows: Game[]) {
  const gameFindMany = vi.fn<(args: Prisma.GameFindManyArgs) => Promise<Game[]>>(() =>
    Promise.resolve(rows),
  );
  // getGamesNeedingAdvice n'utilise que game.findMany : le reste de PrismaClient est inutile ici.
  const db = { game: { findMany: gameFindMany } } as unknown as PrismaClient;
  return { db, gameFindMany };
}

function createFakeWriteDb(create: () => Promise<unknown>) {
  const adviceCreate = vi.fn<(args: Prisma.GameAdviceCreateArgs) => Promise<unknown>>(create);
  // saveGameAdvice n'utilise que gameAdvice.create : le reste de PrismaClient est inutile ici.
  const db = { gameAdvice: { create: adviceCreate } } as unknown as PrismaClient;
  return { db, adviceCreate };
}

describe("getGamesNeedingAdvice", () => {
  it("cherche les matchs à venir des 36 prochaines heures, sans conseil", async () => {
    const { db, gameFindMany } = createFakeReadDb([]);

    await getGamesNeedingAdvice(db, NOW);

    expect(gameFindMany).toHaveBeenCalledWith({
      where: {
        status: "scheduled",
        startsAt: { gt: NOW, lte: new Date("2026-11-24T00:00:00.000Z") },
        advice: null,
      },
      include: { homeTeam: true, visitorTeam: true },
      orderBy: { startsAt: "asc" },
    });
  });

  it("renvoie les matchs trouvés", async () => {
    const { db } = createFakeReadDb(games);

    await expect(getGamesNeedingAdvice(db, NOW)).resolves.toBe(games);
  });
});

describe("saveGameAdvice", () => {
  it("enregistre le conseil avec le modèle qui l'a produit", async () => {
    const { db, adviceCreate } = createFakeWriteDb(() => Promise.resolve({}));

    const saved = await saveGameAdvice(db, 21718162, ADVICE, "claude-haiku-5-5");

    expect(saved).toBe(true);
    expect(adviceCreate).toHaveBeenCalledWith({
      data: {
        gameId: 21718162,
        winner: "home",
        confidence: "medium",
        explanation: ADVICE.explanation,
        model: "claude-haiku-5-5",
      },
    });
  });

  it("renvoie false si le match a déjà un conseil", async () => {
    const { db } = createFakeWriteDb(() =>
      Promise.reject(
        new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
          code: "P2002",
          clientVersion: "7.10.1",
        }),
      ),
    );

    await expect(saveGameAdvice(db, 21718162, ADVICE, "claude-haiku-5-5")).resolves.toBe(false);
  });

  it("laisse remonter les autres erreurs", async () => {
    const { db } = createFakeWriteDb(() => Promise.reject(new Error("Base injoignable")));

    await expect(saveGameAdvice(db, 21718162, ADVICE, "claude-haiku-5-5")).rejects.toThrow(
      "Base injoignable",
    );
  });
});
