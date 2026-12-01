import { describe, expect, it, vi } from "vitest";

import { Prisma, type PrismaClient } from "./generated/prisma/client";
import { getPredictionsOfUser, savePrediction } from "./predictions";

const STARTS_AT = new Date("2026-12-02T01:00:00.000Z");
const BEFORE_KICKOFF = new Date("2026-12-01T20:00:00.000Z");
const AFTER_KICKOFF = new Date("2026-12-02T01:30:00.000Z");

interface FakeGame {
  status: string;
  startsAt: Date;
}

interface FakeDbOptions {
  game?: FakeGame | null;
  existing?: { pick: string } | null;
  create?: () => Promise<unknown>;
}

function createFakeDb({
  game = { status: "scheduled", startsAt: STARTS_AT },
  existing = null,
  create = () => Promise.resolve({}),
}: FakeDbOptions = {}) {
  const gameFindUnique = vi.fn(() => Promise.resolve(game));
  const predictionFindUnique = vi.fn(() => Promise.resolve(existing));
  const predictionCreate = vi.fn(create);
  const predictionUpdateMany = vi.fn(() => Promise.resolve({ count: 1 }));
  const predictionFindMany = vi.fn(() => Promise.resolve([]));
  // Les fonctions testées n'utilisent que ces méthodes : le reste de PrismaClient est inutile ici.
  const db = {
    game: { findUnique: gameFindUnique },
    prediction: {
      findUnique: predictionFindUnique,
      create: predictionCreate,
      updateMany: predictionUpdateMany,
      findMany: predictionFindMany,
    },
  } as unknown as PrismaClient;
  return { db, predictionCreate, predictionUpdateMany, predictionFindMany };
}

describe("savePrediction", () => {
  it("refuse un match introuvable sans écrire", async () => {
    const { db, predictionCreate, predictionUpdateMany } = createFakeDb({ game: null });

    const result = await savePrediction(db, "user-1", 42, "home", BEFORE_KICKOFF);

    expect(result).toEqual({ ok: false, error: "game-not-found" });
    expect(predictionCreate).not.toHaveBeenCalled();
    expect(predictionUpdateMany).not.toHaveBeenCalled();
  });

  it("refuse après le coup d'envoi sans écrire", async () => {
    const { db, predictionCreate, predictionUpdateMany } = createFakeDb();

    const result = await savePrediction(db, "user-1", 42, "home", AFTER_KICKOFF);

    expect(result).toEqual({ ok: false, error: "prediction-locked" });
    expect(predictionCreate).not.toHaveBeenCalled();
    expect(predictionUpdateMany).not.toHaveBeenCalled();
  });

  it("refuse un match déjà commencé même avant l'heure prévue", async () => {
    const { db, predictionCreate } = createFakeDb({
      game: { status: "in_progress", startsAt: STARTS_AT },
    });

    const result = await savePrediction(db, "user-1", 42, "home", BEFORE_KICKOFF);

    expect(result).toEqual({ ok: false, error: "prediction-locked" });
    expect(predictionCreate).not.toHaveBeenCalled();
  });

  it("crée le pronostic s'il n'existe pas encore", async () => {
    const { db, predictionCreate, predictionUpdateMany } = createFakeDb();

    const result = await savePrediction(db, "user-1", 42, "visitor", BEFORE_KICKOFF);

    expect(result).toEqual({ ok: true });
    expect(predictionCreate).toHaveBeenCalledWith({
      data: { userId: "user-1", gameId: 42, pick: "visitor", createdAt: BEFORE_KICKOFF },
    });
    expect(predictionUpdateMany).not.toHaveBeenCalled();
  });

  it("n'écrit rien si le côté choisi est le même", async () => {
    const { db, predictionCreate, predictionUpdateMany } = createFakeDb({
      existing: { pick: "home" },
    });

    const result = await savePrediction(db, "user-1", 42, "home", BEFORE_KICKOFF);

    expect(result).toEqual({ ok: true });
    expect(predictionCreate).not.toHaveBeenCalled();
    expect(predictionUpdateMany).not.toHaveBeenCalled();
  });

  it("change de côté et date la modification", async () => {
    const { db, predictionUpdateMany } = createFakeDb({ existing: { pick: "home" } });

    const result = await savePrediction(db, "user-1", 42, "visitor", BEFORE_KICKOFF);

    expect(result).toEqual({ ok: true });
    expect(predictionUpdateMany).toHaveBeenCalledWith({
      where: { userId: "user-1", gameId: 42, pick: { not: "visitor" } },
      data: { pick: "visitor", updatedAt: BEFORE_KICKOFF },
    });
  });

  it("met à jour si une autre requête a créé le pronostic entre-temps", async () => {
    const { db, predictionUpdateMany } = createFakeDb({
      create: () =>
        Promise.reject(
          new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
            code: "P2002",
            clientVersion: "7.10.1",
          }),
        ),
    });

    const result = await savePrediction(db, "user-1", 42, "visitor", BEFORE_KICKOFF);

    expect(result).toEqual({ ok: true });
    expect(predictionUpdateMany).toHaveBeenCalledOnce();
  });

  it("laisse remonter une autre erreur de la base", async () => {
    const { db } = createFakeDb({ create: () => Promise.reject(new Error("connexion perdue")) });

    await expect(savePrediction(db, "user-1", 42, "home", BEFORE_KICKOFF)).rejects.toThrow(
      "connexion perdue",
    );
  });
});

describe("getPredictionsOfUser", () => {
  it("renvoie une liste vide sans interroger la base", async () => {
    const { db, predictionFindMany } = createFakeDb();

    expect(await getPredictionsOfUser(db, "user-1", [])).toEqual([]);
    expect(predictionFindMany).not.toHaveBeenCalled();
  });

  it("ne lit que les pronostics du joueur pour les matchs demandés", async () => {
    const { db, predictionFindMany } = createFakeDb();

    await getPredictionsOfUser(db, "user-1", [42, 43]);

    expect(predictionFindMany).toHaveBeenCalledWith({
      where: { userId: "user-1", gameId: { in: [42, 43] } },
      select: { gameId: true, pick: true, createdAt: true, updatedAt: true },
    });
  });
});
