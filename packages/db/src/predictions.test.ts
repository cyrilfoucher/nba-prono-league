import { getParisDayRange, SEASON_START } from "@repo/core";
import { describe, expect, it, vi } from "vitest";

import { Prisma, type PrismaClient } from "./generated/prisma/client";
import {
  getFinalPredictionsOfUsers,
  getPredictionHistoryOfUser,
  getPredictionsOfUser,
  getSeasonPredictionsOfUser,
  savePrediction,
} from "./predictions";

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

describe("getFinalPredictionsOfUsers", () => {
  const FINAL_GAME = {
    id: 42,
    status: "final",
    startsAt: STARTS_AT,
    homeScore: 110,
    visitorScore: 102,
  };

  function createFakeDb(rows: unknown[] = []) {
    const predictionFindMany = vi.fn<(args: Prisma.PredictionFindManyArgs) => Promise<unknown>>(
      () => Promise.resolve(rows),
    );
    // getFinalPredictionsOfUsers n'utilise que prediction.findMany : le reste est inutile ici.
    const db = { prediction: { findMany: predictionFindMany } } as unknown as PrismaClient;
    return { db, predictionFindMany };
  }

  it("ne lit que les pronostics des joueurs demandés, sur des matchs terminés de la saison", async () => {
    const { db, predictionFindMany } = createFakeDb();

    await getFinalPredictionsOfUsers(db, ["user-1", "user-2"]);

    expect(predictionFindMany).toHaveBeenCalledOnce();
    expect(predictionFindMany.mock.calls[0]?.[0].where).toEqual({
      userId: { in: ["user-1", "user-2"] },
      game: { status: "final", startsAt: { gte: getParisDayRange(SEASON_START).start } },
    });
  });

  it("sépare les pronostics et les matchs, chaque match une seule fois", async () => {
    const { db } = createFakeDb([
      { userId: "user-1", gameId: 42, pick: "home", game: FINAL_GAME },
      { userId: "user-2", gameId: 42, pick: "visitor", game: FINAL_GAME },
    ]);

    const result = await getFinalPredictionsOfUsers(db, ["user-1", "user-2"]);

    expect(result).toEqual({
      predictions: [
        { userId: "user-1", gameId: 42, pick: "home" },
        { userId: "user-2", gameId: 42, pick: "visitor" },
      ],
      games: [FINAL_GAME],
    });
  });

  it("renvoie des listes vides sans interroger la base quand il n'y a aucun joueur", async () => {
    const { db, predictionFindMany } = createFakeDb();

    expect(await getFinalPredictionsOfUsers(db, [])).toEqual({ predictions: [], games: [] });
    expect(predictionFindMany).not.toHaveBeenCalled();
  });
});

describe("getSeasonPredictionsOfUser", () => {
  const TEAM = { id: 1, name: "Atlanta Hawks", abbreviation: "ATL", conference: "East" };

  function createFakeDb(rows: unknown[] = []) {
    const predictionFindMany = vi.fn<(args: Prisma.PredictionFindManyArgs) => Promise<unknown>>(
      () => Promise.resolve(rows),
    );
    // getSeasonPredictionsOfUser n'utilise que prediction.findMany : le reste est inutile ici.
    const db = { prediction: { findMany: predictionFindMany } } as unknown as PrismaClient;
    return { db, predictionFindMany };
  }

  it("ne lit que les pronostics du joueur sur les matchs de la saison, tous statuts confondus", async () => {
    const { db, predictionFindMany } = createFakeDb();

    await getSeasonPredictionsOfUser(db, "user-1");

    expect(predictionFindMany).toHaveBeenCalledOnce();
    expect(predictionFindMany.mock.calls[0]?.[0].where).toEqual({
      userId: "user-1",
      game: { startsAt: { gte: getParisDayRange(SEASON_START).start } },
    });
  });

  it("trie du match le plus récent au plus ancien", async () => {
    const { db, predictionFindMany } = createFakeDb();

    await getSeasonPredictionsOfUser(db, "user-1");

    expect(predictionFindMany.mock.calls[0]?.[0].orderBy).toEqual({
      game: { startsAt: "desc" },
    });
  });

  it("lit le côté choisi et le match complet avec ses équipes", async () => {
    const { db, predictionFindMany } = createFakeDb();

    await getSeasonPredictionsOfUser(db, "user-1");

    const teamSelect = { id: true, name: true, abbreviation: true, conference: true };
    expect(predictionFindMany.mock.calls[0]?.[0].select).toEqual({
      pick: true,
      game: {
        select: {
          id: true,
          startsAt: true,
          status: true,
          homeScore: true,
          visitorScore: true,
          isNbaCupFinal: true,
          homeTeam: { select: teamSelect },
          visitorTeam: { select: teamSelect },
        },
      },
    });
  });

  it("renvoie les lignes telles que la base les donne", async () => {
    const row = {
      pick: "home",
      game: {
        id: 42,
        startsAt: STARTS_AT,
        status: "final",
        homeScore: 110,
        visitorScore: 102,
        isNbaCupFinal: false,
        homeTeam: TEAM,
        visitorTeam: { ...TEAM, id: 2, name: "Boston Celtics", abbreviation: "BOS" },
      },
    };
    const { db } = createFakeDb([row]);

    expect(await getSeasonPredictionsOfUser(db, "user-1")).toEqual([row]);
  });
});

describe("getPredictionHistoryOfUser", () => {
  const HOME_SCORE_REF = { modelName: "Game", name: "homeScore" };
  const VISITOR_SCORE_REF = { modelName: "Game", name: "visitorScore" };
  const SEASON_WHERE = {
    userId: "user-1",
    game: { startsAt: { gte: getParisDayRange(SEASON_START).start } },
  };
  const DEFAULT_OPTIONS = { page: 1, pageSize: 10, filter: "tous", sort: "recents" } as const;

  function createFakeDb(total = 0) {
    const predictionCount = vi.fn<(args: Prisma.PredictionCountArgs) => Promise<number>>(() =>
      Promise.resolve(total),
    );
    const predictionFindMany = vi.fn<(args: Prisma.PredictionFindManyArgs) => Promise<unknown>>(
      () => Promise.resolve([]),
    );
    // Seuls count, findMany et les références de colonnes de Game servent ici.
    const db = {
      game: { fields: { homeScore: HOME_SCORE_REF, visitorScore: VISITOR_SCORE_REF } },
      prediction: { count: predictionCount, findMany: predictionFindMany },
    } as unknown as PrismaClient;
    return { db, predictionCount, predictionFindMany };
  }

  async function getWheres(filter: "tous" | "bons" | "rates" | "en-attente") {
    const { db, predictionCount, predictionFindMany } = createFakeDb(5);
    await getPredictionHistoryOfUser(db, "user-1", { ...DEFAULT_OPTIONS, filter });
    return {
      countWhere: predictionCount.mock.calls[0]?.[0].where,
      findManyWhere: predictionFindMany.mock.calls[0]?.[0].where,
    };
  }

  it("filtre « tous » : seulement les pronostics du joueur sur la saison", async () => {
    const { countWhere, findManyWhere } = await getWheres("tous");

    const expected = { AND: [SEASON_WHERE, {}] };
    expect(countWhere).toEqual(expected);
    expect(findManyWhere).toEqual(expected);
  });

  it("filtre « bons » : match terminé et le côté choisi a marqué plus de points", async () => {
    const { countWhere, findManyWhere } = await getWheres("bons");

    const expected = {
      AND: [
        SEASON_WHERE,
        {
          OR: [
            { pick: "home", game: { status: "final", homeScore: { gt: VISITOR_SCORE_REF } } },
            { pick: "visitor", game: { status: "final", visitorScore: { gt: HOME_SCORE_REF } } },
          ],
        },
      ],
    };
    expect(countWhere).toEqual(expected);
    expect(findManyWhere).toEqual(expected);
  });

  it("filtre « rates » : match terminé et le côté choisi a marqué moins de points", async () => {
    const { countWhere, findManyWhere } = await getWheres("rates");

    const expected = {
      AND: [
        SEASON_WHERE,
        {
          OR: [
            { pick: "home", game: { status: "final", homeScore: { lt: VISITOR_SCORE_REF } } },
            { pick: "visitor", game: { status: "final", visitorScore: { lt: HOME_SCORE_REF } } },
          ],
        },
      ],
    };
    expect(countWhere).toEqual(expected);
    expect(findManyWhere).toEqual(expected);
  });

  it("filtre « en-attente » : tout match qui n'est pas terminé", async () => {
    const { countWhere, findManyWhere } = await getWheres("en-attente");

    const expected = { AND: [SEASON_WHERE, { game: { status: { not: "final" } } }] };
    expect(countWhere).toEqual(expected);
    expect(findManyWhere).toEqual(expected);
  });

  it("tri « recents » : du plus récent au plus ancien, départagé par l'id du match", async () => {
    const { db, predictionFindMany } = createFakeDb(5);

    await getPredictionHistoryOfUser(db, "user-1", { ...DEFAULT_OPTIONS, sort: "recents" });

    expect(predictionFindMany.mock.calls[0]?.[0].orderBy).toEqual([
      { game: { startsAt: "desc" } },
      { game: { id: "desc" } },
    ]);
  });

  it("tri « anciens » : du plus ancien au plus récent, départagé par l'id du match", async () => {
    const { db, predictionFindMany } = createFakeDb(5);

    await getPredictionHistoryOfUser(db, "user-1", { ...DEFAULT_OPTIONS, sort: "anciens" });

    expect(predictionFindMany.mock.calls[0]?.[0].orderBy).toEqual([
      { game: { startsAt: "asc" } },
      { game: { id: "asc" } },
    ]);
  });

  it("ramène une page trop grande à la dernière page", async () => {
    const { db, predictionFindMany } = createFakeDb(23);

    const result = await getPredictionHistoryOfUser(db, "user-1", { ...DEFAULT_OPTIONS, page: 5 });

    expect(result).toEqual({ predictions: [], total: 23, pageCount: 3, page: 3 });
    expect(predictionFindMany.mock.calls[0]?.[0].skip).toBe(20);
    expect(predictionFindMany.mock.calls[0]?.[0].take).toBe(10);
  });

  it("affiche une seule page vide quand le joueur n'a aucun pronostic", async () => {
    const { db, predictionFindMany } = createFakeDb(0);

    const result = await getPredictionHistoryOfUser(db, "user-1", DEFAULT_OPTIONS);

    expect(result).toEqual({ predictions: [], total: 0, pageCount: 1, page: 1 });
    expect(predictionFindMany.mock.calls[0]?.[0].skip).toBe(0);
  });

  it("saute les pronostics des pages précédentes", async () => {
    const { db, predictionFindMany } = createFakeDb(23);

    const result = await getPredictionHistoryOfUser(db, "user-1", { ...DEFAULT_OPTIONS, page: 2 });

    expect(result.page).toBe(2);
    expect(predictionFindMany.mock.calls[0]?.[0].skip).toBe(10);
    expect(predictionFindMany.mock.calls[0]?.[0].take).toBe(10);
  });
});
