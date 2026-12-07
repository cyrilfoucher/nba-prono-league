import { readFileSync } from "node:fs";

import {
  fetchGamesByDates,
  getParisDayRange,
  MAX_LEAGUE_MEMBERS,
  SEASON_START,
  type Game,
} from "@repo/core";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { Prisma, type PrismaClient } from "./generated/prisma/client";
import {
  createLeague,
  getLeagueForMember,
  getLeagueInvitation,
  getLeaguesOfUser,
  getLeagueStandingsOfUser,
  getMemberPredictionsInLeague,
  joinLeague,
} from "./leagues";
import { SEASON_PREDICTION_SELECT } from "./predictions";

const CREATED_AT = new Date("2026-11-30T15:00:00.000Z");

// Entrée déjà validée par joinLeagueSchema : pseudo en minuscules, code normalisé.
const INVITATION = { creatorUsername: "moussa_23", code: "ABC234" };

function uniqueViolation() {
  return new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
    code: "P2002",
    clientVersion: "7.10.1",
  });
}

describe("createLeague", () => {
  function createFakeDb(create: (args: Prisma.LeagueCreateArgs) => Promise<unknown>) {
    const leagueCreate = vi.fn(create);
    // createLeague n'utilise que league.create : le reste de PrismaClient est inutile ici.
    const db = { league: { create: leagueCreate } } as unknown as PrismaClient;
    return { db, leagueCreate };
  }

  it("crée la ligue avec le nom nettoyé et inscrit le créateur comme membre", async () => {
    const { db, leagueCreate } = createFakeDb((args) =>
      Promise.resolve({ id: "league-1", inviteCode: args.data.inviteCode }),
    );

    const result = await createLeague(db, "user-1", { name: "  Les Dunkers  " });

    expect(leagueCreate).toHaveBeenCalledOnce();
    const data = leagueCreate.mock.calls[0]?.[0].data;
    expect(data?.name).toBe("Les Dunkers");
    expect(data?.creatorId).toBe("user-1");
    expect(data?.members).toEqual({ create: { userId: "user-1" } });
    expect(result).toEqual({ id: "league-1", inviteCode: data?.inviteCode });
  });

  it("refuse un nom invalide sans écrire en base", async () => {
    const { db, leagueCreate } = createFakeDb(() => Promise.resolve({}));

    await expect(createLeague(db, "user-1", { name: "ab" })).rejects.toThrow();
    expect(leagueCreate).not.toHaveBeenCalled();
  });

  it("tire un nouveau code quand le premier est déjà pris", async () => {
    let calls = 0;
    const { db, leagueCreate } = createFakeDb((args) => {
      calls++;
      if (calls === 1) {
        return Promise.reject(uniqueViolation());
      }
      return Promise.resolve({ id: "league-1", inviteCode: args.data.inviteCode });
    });

    const result = await createLeague(db, "user-1", { name: "Les Dunkers" });

    expect(leagueCreate).toHaveBeenCalledTimes(2);
    expect(result.id).toBe("league-1");
  });

  it("abandonne après 5 codes déjà pris", async () => {
    const { db, leagueCreate } = createFakeDb(() => Promise.reject(uniqueViolation()));

    await expect(createLeague(db, "user-1", { name: "Les Dunkers" })).rejects.toThrow(
      "Aucun code d'invitation libre",
    );
    expect(leagueCreate).toHaveBeenCalledTimes(5);
  });

  it("propage les autres erreurs sans réessayer", async () => {
    const { db, leagueCreate } = createFakeDb(() => Promise.reject(new Error("base injoignable")));

    await expect(createLeague(db, "user-1", { name: "Les Dunkers" })).rejects.toThrow(
      "base injoignable",
    );
    expect(leagueCreate).toHaveBeenCalledOnce();
  });
});

describe("joinLeague", () => {
  interface FakeJoinOptions {
    leagueIds: string[];
    memberCount?: number;
    isAlreadyMember?: boolean;
    createError?: Error;
  }

  function createFakeDb({
    leagueIds,
    memberCount = 3,
    isAlreadyMember = false,
    createError,
  }: FakeJoinOptions) {
    const queryRaw = vi.fn<
      (strings: TemplateStringsArray, ...values: unknown[]) => Promise<{ id: string }[]>
    >(() => Promise.resolve(leagueIds.map((id) => ({ id }))));
    const count = vi.fn(() => Promise.resolve(memberCount));
    const findUnique = vi.fn(() => Promise.resolve(isAlreadyMember ? { userId: "user-2" } : null));
    const create = vi.fn<(args: Prisma.LeagueMemberCreateArgs) => Promise<unknown>>(() =>
      createError ? Promise.reject(createError) : Promise.resolve({}),
    );
    const tx = { $queryRaw: queryRaw, leagueMember: { count, findUnique, create } };
    const transaction = vi.fn((fn: (client: typeof tx) => Promise<unknown>) => fn(tx));
    // joinLeague n'utilise que $transaction et, dedans, $queryRaw et leagueMember.
    const db = { $transaction: transaction } as unknown as PrismaClient;
    return { db, queryRaw, create, transaction };
  }

  it("ajoute le joueur à la ligue", async () => {
    const { db, create } = createFakeDb({ leagueIds: ["league-1"] });

    const result = await joinLeague(db, "user-2", INVITATION);

    expect(result).toEqual({ ok: true, leagueId: "league-1" });
    expect(create).toHaveBeenCalledWith({ data: { leagueId: "league-1", userId: "user-2" } });
  });

  it("verrouille la ligue seule et la cherche par code et pseudo du créateur", async () => {
    const { db, queryRaw, transaction } = createFakeDb({ leagueIds: ["league-1"] });

    await joinLeague(db, "user-2", INVITATION);

    expect(transaction).toHaveBeenCalledOnce();
    const [strings, ...values] = queryRaw.mock.calls[0] ?? [];
    const sql = strings?.join("?") ?? "";
    expect(sql).toContain('JOIN "user" ON "user"."id" = "league"."creatorId"');
    expect(sql).toContain('FOR UPDATE OF "league"');
    expect(values).toEqual(["ABC234", "moussa_23"]);
  });

  it("signale un code et un pseudo qui ne correspondent à aucune ligue", async () => {
    const { db, create } = createFakeDb({ leagueIds: [] });

    const result = await joinLeague(db, "user-2", { creatorUsername: "moussa_23", code: "ZZZZZZ" });

    expect(result).toEqual({ ok: false, error: "league-not-found" });
    expect(create).not.toHaveBeenCalled();
  });

  it("refuse un joueur déjà membre", async () => {
    const { db, create } = createFakeDb({ leagueIds: ["league-1"], isAlreadyMember: true });

    const result = await joinLeague(db, "user-2", INVITATION);

    expect(result).toEqual({ ok: false, error: "already-member" });
    expect(create).not.toHaveBeenCalled();
  });

  it("refuse l'adhésion quand la ligue est pleine", async () => {
    const { db, create } = createFakeDb({
      leagueIds: ["league-1"],
      memberCount: MAX_LEAGUE_MEMBERS,
    });

    const result = await joinLeague(db, "user-2", INVITATION);

    expect(result).toEqual({ ok: false, error: "league-full" });
    expect(create).not.toHaveBeenCalled();
  });

  it("accepte le joueur qui prend la dernière place", async () => {
    const { db } = createFakeDb({ leagueIds: ["league-1"], memberCount: MAX_LEAGUE_MEMBERS - 1 });

    const result = await joinLeague(db, "user-2", INVITATION);

    expect(result).toEqual({ ok: true, leagueId: "league-1" });
  });

  it("transforme une adhésion en double détectée par la base en already-member", async () => {
    const { db } = createFakeDb({ leagueIds: ["league-1"], createError: uniqueViolation() });

    const result = await joinLeague(db, "user-2", INVITATION);

    expect(result).toEqual({ ok: false, error: "already-member" });
  });

  it("propage les autres erreurs", async () => {
    const { db } = createFakeDb({
      leagueIds: ["league-1"],
      createError: new Error("base injoignable"),
    });

    await expect(joinLeague(db, "user-2", INVITATION)).rejects.toThrow("base injoignable");
  });
});

describe("getLeaguesOfUser", () => {
  function createFakeDb(rows: unknown[]) {
    const findMany = vi.fn<(args: Prisma.LeagueFindManyArgs) => Promise<unknown[]>>(() =>
      Promise.resolve(rows),
    );
    // getLeaguesOfUser n'utilise que league.findMany : le reste de PrismaClient est inutile ici.
    const db = { league: { findMany } } as unknown as PrismaClient;
    return { db, findMany };
  }

  it("liste les ligues du joueur avec leur nombre de membres", async () => {
    const { db, findMany } = createFakeDb([
      {
        id: "league-1",
        name: "Les Dunkers",
        inviteCode: "ABC234",
        creatorId: "user-1",
        createdAt: CREATED_AT,
        _count: { members: 4 },
      },
      {
        id: "league-2",
        name: "Bureau",
        inviteCode: "XYZ789",
        creatorId: "user-9",
        createdAt: CREATED_AT,
        _count: { members: 12 },
      },
    ]);

    const result = await getLeaguesOfUser(db, "user-1");

    expect(findMany.mock.calls[0]?.[0].where).toEqual({ members: { some: { userId: "user-1" } } });
    expect(result).toEqual([
      {
        id: "league-1",
        name: "Les Dunkers",
        inviteCode: "ABC234",
        createdAt: CREATED_AT,
        isCreator: true,
        memberCount: 4,
      },
      {
        id: "league-2",
        name: "Bureau",
        inviteCode: "XYZ789",
        createdAt: CREATED_AT,
        isCreator: false,
        memberCount: 12,
      },
    ]);
  });

  it("indique isCreator à false pour une ligue sans créateur", async () => {
    const { db } = createFakeDb([
      {
        id: "league-1",
        name: "Les Dunkers",
        inviteCode: "ABC234",
        creatorId: null,
        createdAt: CREATED_AT,
        _count: { members: 3 },
      },
    ]);

    const result = await getLeaguesOfUser(db, "user-1");

    expect(result[0]?.isCreator).toBe(false);
  });
});

describe("getLeagueForMember", () => {
  function createFakeDb(row: unknown) {
    const findFirst = vi.fn<(args: Prisma.LeagueFindFirstArgs) => Promise<unknown>>(() =>
      Promise.resolve(row),
    );
    // getLeagueForMember n'utilise que league.findFirst : le reste de PrismaClient est inutile ici.
    const db = { league: { findFirst } } as unknown as PrismaClient;
    return { db, findFirst };
  }

  // Créateur supprimé : creatorId et la relation creator valent null (onDelete: SetNull).
  function leagueRow(creatorId: string | null) {
    return {
      id: "league-1",
      name: "Les Dunkers",
      inviteCode: "ABC234",
      creatorId,
      creator: creatorId === null ? null : { username: "cyril", displayUsername: "Cyril" },
      createdAt: CREATED_AT,
      members: [
        {
          joinedAt: CREATED_AT,
          user: { id: "user-1", name: "cyril", username: "cyril", displayUsername: "Cyril" },
        },
        {
          joinedAt: CREATED_AT,
          user: { id: "user-2", name: "marie", username: null, displayUsername: null },
        },
      ],
    };
  }

  it("renvoie la ligue et ses membres à un membre", async () => {
    const { db, findFirst } = createFakeDb(leagueRow("user-1"));

    const result = await getLeagueForMember(db, "league-1", "user-2");

    expect(findFirst.mock.calls[0]?.[0].where).toEqual({
      id: "league-1",
      members: { some: { userId: "user-2" } },
    });
    expect(result).toEqual({
      id: "league-1",
      name: "Les Dunkers",
      inviteCode: "ABC234",
      createdAt: CREATED_AT,
      creatorUsername: "cyril",
      creatorDisplayName: "Cyril",
      members: [
        { id: "user-1", username: "Cyril", joinedAt: CREATED_AT, isCreator: true },
        { id: "user-2", username: "marie", joinedAt: CREATED_AT, isCreator: false },
      ],
    });
  });

  it("renvoie null à un non-membre ou pour une ligue inconnue", async () => {
    const { db } = createFakeDb(null);

    const result = await getLeagueForMember(db, "league-1", "user-3");

    expect(result).toBeNull();
  });

  it("lit le pseudo exact du créateur, pas son nom affiché", async () => {
    const { db, findFirst } = createFakeDb(leagueRow("user-1"));

    const result = await getLeagueForMember(db, "league-1", "user-2");

    expect(findFirst.mock.calls[0]?.[0].include?.creator).toEqual({
      select: { username: true, displayUsername: true },
    });
    // displayUsername vaut « Cyril » : creatorUsername reste la colonne username.
    expect(result?.creatorUsername).toBe("cyril");
  });

  it("renvoie le pseudo du créateur tel qu'il l'a saisi pour l'affichage", async () => {
    const { db } = createFakeDb(leagueRow("user-1"));

    const result = await getLeagueForMember(db, "league-1", "user-2");

    expect(result?.creatorDisplayName).toBe("Cyril");
  });

  it("se rabat sur username quand le créateur n'a pas de displayUsername", async () => {
    // Ligne modifiée : displayUsername du créateur mis à null.
    const row = { ...leagueRow("user-1"), creator: { username: "cyril", displayUsername: null } };
    const { db } = createFakeDb(row);

    const result = await getLeagueForMember(db, "league-1", "user-2");

    expect(result?.creatorDisplayName).toBe("cyril");
  });

  it("renvoie creatorUsername et creatorDisplayName à null quand le créateur a supprimé son compte", async () => {
    const { db } = createFakeDb(leagueRow(null));

    const result = await getLeagueForMember(db, "league-1", "user-2");

    expect(result?.creatorUsername).toBeNull();
    expect(result?.creatorDisplayName).toBeNull();
  });

  it("indique isCreator à false pour tous les membres d'une ligue sans créateur", async () => {
    const { db } = createFakeDb(leagueRow(null));

    const result = await getLeagueForMember(db, "league-1", "user-2");

    expect(result?.members.map((member) => member.isCreator)).toEqual([false, false]);
  });
});

describe("getLeagueInvitation", () => {
  function createFakeDb(row: unknown) {
    const findFirst = vi.fn<(args: Prisma.LeagueFindFirstArgs) => Promise<unknown>>(() =>
      Promise.resolve(row),
    );
    // getLeagueInvitation n'utilise que league.findFirst : le reste de PrismaClient est inutile ici.
    const db = { league: { findFirst } } as unknown as PrismaClient;
    return { db, findFirst };
  }

  it("renvoie le nom, le nombre de membres et le pseudo affiché du créateur", async () => {
    const { db } = createFakeDb({
      id: "league-1",
      name: "Les Dunkers",
      creator: { displayUsername: "Moussa_23" },
      _count: { members: 7 },
    });

    const result = await getLeagueInvitation(db, INVITATION);

    expect(result).toEqual({
      id: "league-1",
      name: "Les Dunkers",
      memberCount: 7,
      creatorName: "Moussa_23",
    });
  });

  it("affiche le pseudo saisi quand le créateur n'a pas de forme affichée", async () => {
    const { db } = createFakeDb({
      id: "league-1",
      name: "Les Dunkers",
      creator: { displayUsername: null },
      _count: { members: 7 },
    });

    const result = await getLeagueInvitation(db, INVITATION);

    expect(result?.creatorName).toBe("moussa_23");
  });

  it("cherche la ligue par code et pseudo du créateur", async () => {
    const { db, findFirst } = createFakeDb(null);

    await getLeagueInvitation(db, INVITATION);

    expect(findFirst.mock.calls[0]?.[0].where).toEqual({
      inviteCode: "ABC234",
      creator: { username: "moussa_23" },
    });
  });

  it("renvoie null quand aucune ligue ne correspond", async () => {
    const { db } = createFakeDb(null);

    const result = await getLeagueInvitation(db, { creatorUsername: "joueur_1", code: "ABC234" });

    expect(result).toBeNull();
  });
});

describe("getLeagueStandingsOfUser", () => {
  const JOINED_AT = new Date("2026-11-30T16:00:00.000Z");
  const FINAL_GAME = {
    id: 42,
    status: "final",
    startsAt: new Date("2026-12-02T01:00:00.000Z"),
    homeScore: 110,
    visitorScore: 102,
  };

  function createFakeDb(leagueRows: unknown[], predictionRows: unknown[] = []) {
    const leagueFindMany = vi.fn<(args: Prisma.LeagueFindManyArgs) => Promise<unknown[]>>(() =>
      Promise.resolve(leagueRows),
    );
    const predictionFindMany = vi.fn<(args: Prisma.PredictionFindManyArgs) => Promise<unknown>>(
      () => Promise.resolve(predictionRows),
    );
    // getLeagueStandingsOfUser n'utilise que league.findMany et prediction.findMany.
    const db = {
      league: { findMany: leagueFindMany },
      prediction: { findMany: predictionFindMany },
    } as unknown as PrismaClient;
    return { db, leagueFindMany, predictionFindMany };
  }

  const LEAGUES = [
    {
      id: "league-1",
      name: "Les Dunkers",
      members: [
        { userId: "user-1", joinedAt: JOINED_AT },
        { userId: "user-2", joinedAt: JOINED_AT },
      ],
    },
    {
      id: "league-2",
      name: "Bureau",
      members: [
        { userId: "user-1", joinedAt: JOINED_AT },
        { userId: "user-3", joinedAt: JOINED_AT },
      ],
    },
  ];

  it("lit les ligues du joueur avec leurs membres, de la plus ancienne à la plus récente", async () => {
    const { db, leagueFindMany } = createFakeDb(LEAGUES);

    await getLeagueStandingsOfUser(db, "user-1");

    expect(leagueFindMany).toHaveBeenCalledOnce();
    const args = leagueFindMany.mock.calls[0]?.[0];
    expect(args?.where).toEqual({ members: { some: { userId: "user-1" } } });
    expect(args?.select).toEqual({
      id: true,
      name: true,
      members: { select: { userId: true, joinedAt: true } },
    });
    expect(args?.orderBy).toEqual({ createdAt: "asc" });
  });

  it("lit en une seule requête les pronostics de tous les membres, chacun une seule fois", async () => {
    const { db, predictionFindMany } = createFakeDb(LEAGUES);

    await getLeagueStandingsOfUser(db, "user-1");

    expect(predictionFindMany).toHaveBeenCalledOnce();
    expect(predictionFindMany.mock.calls[0]?.[0].where).toEqual({
      userId: { in: ["user-1", "user-2", "user-3"] },
      game: { status: "final", startsAt: { gte: getParisDayRange(SEASON_START).start } },
    });
  });

  it("renvoie les ligues, les pronostics et les matchs", async () => {
    const { db } = createFakeDb(LEAGUES, [
      { userId: "user-2", gameId: 42, pick: "home", game: FINAL_GAME },
      { userId: "user-3", gameId: 42, pick: "visitor", game: FINAL_GAME },
    ]);

    const result = await getLeagueStandingsOfUser(db, "user-1");

    expect(result).toEqual({
      leagues: LEAGUES,
      predictions: [
        { userId: "user-2", gameId: 42, pick: "home" },
        { userId: "user-3", gameId: 42, pick: "visitor" },
      ],
      games: [FINAL_GAME],
    });
  });

  it("renvoie des listes vides sans lire les pronostics quand le joueur n'a aucune ligue", async () => {
    const { db, predictionFindMany } = createFakeDb([]);

    const result = await getLeagueStandingsOfUser(db, "user-1");

    expect(result).toEqual({ leagues: [], predictions: [], games: [] });
    expect(predictionFindMany).not.toHaveBeenCalled();
  });
});

describe("getMemberPredictionsInLeague", () => {
  function readFixture(name: string): string {
    return readFileSync(
      new URL(`../../core/src/balldontlie/fixtures/${name}`, import.meta.url),
      "utf8",
    );
  }

  let games: Game[];

  beforeAll(async () => {
    // On passe par la vraie fonction de core, avec un fetch simulé qui renvoie la fixture.
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve(new Response(readFixture("games-2026-11-22.json"), { status: 200 })),
      ),
    );
    try {
      games = await fetchGamesByDates(["2026-11-22"], "test-api-key");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  function gameById(id: number): Game {
    const game = games.find((g) => g.id === id);
    if (!game) {
      throw new Error(`Match ${String(id)} absent de la fixture`);
    }
    return game;
  }

  // Tous les matchs de la fixture sont terminés.
  const NOW = new Date("2026-11-23T06:00:00.000Z");
  // Arrivée avant le début de saison : c'est alors le début de saison qui borne les matchs.
  const JOINED_AT = new Date("2026-09-15T12:00:00.000Z");
  const SEASON_START_AT = getParisDayRange(SEASON_START).start;

  interface FakeMembership {
    userId: string;
    joinedAt: Date;
    user: { name: string; username: string | null; displayUsername: string | null };
  }

  function membership(userId: string, joinedAt = JOINED_AT): FakeMembership {
    return {
      userId,
      joinedAt,
      user: { name: userId, username: userId, displayUsername: userId.toUpperCase() },
    };
  }

  interface FakeDbOptions {
    memberships?: FakeMembership[];
    bet?: { startDay: string; endDay: string } | null;
    total?: number;
    rows?: { pick: string; game: Game }[];
  }

  function createFakeDb({
    memberships = [membership("user-1"), membership("user-2")],
    bet = null,
    total = 0,
    rows = [],
  }: FakeDbOptions = {}) {
    const memberFindMany = vi.fn<(args: Prisma.LeagueMemberFindManyArgs) => Promise<unknown>>(() =>
      Promise.resolve(memberships),
    );
    const betFindFirst = vi.fn<(args: Prisma.BetFindFirstArgs) => Promise<unknown>>(() =>
      Promise.resolve(bet),
    );
    const predictionCount = vi.fn<(args: Prisma.PredictionCountArgs) => Promise<number>>(() =>
      Promise.resolve(total),
    );
    const predictionFindMany = vi.fn<(args: Prisma.PredictionFindManyArgs) => Promise<unknown>>(
      () => Promise.resolve(rows),
    );
    // Seuls leagueMember.findMany, bet.findFirst, prediction.count et prediction.findMany servent ici.
    const db = {
      leagueMember: { findMany: memberFindMany },
      bet: { findFirst: betFindFirst },
      prediction: { count: predictionCount, findMany: predictionFindMany },
    } as unknown as PrismaClient;
    return { db, memberFindMany, betFindFirst, predictionCount, predictionFindMany };
  }

  it("cherche le joueur qui regarde et le membre regardé dans la ligue", async () => {
    const { db, memberFindMany } = createFakeDb();

    await getMemberPredictionsInLeague(db, "league-1", "user-1", "user-2", {}, NOW);

    expect(memberFindMany.mock.calls[0]?.[0].where).toEqual({
      leagueId: "league-1",
      userId: { in: ["user-1", "user-2"] },
    });
  });

  it("renvoie null quand le joueur qui regarde n'est pas membre", async () => {
    const { db, betFindFirst, predictionCount, predictionFindMany } = createFakeDb({
      memberships: [membership("user-2")],
    });

    const result = await getMemberPredictionsInLeague(db, "league-1", "user-3", "user-2", {}, NOW);

    expect(result).toBeNull();
    expect(betFindFirst).not.toHaveBeenCalled();
    expect(predictionCount).not.toHaveBeenCalled();
    expect(predictionFindMany).not.toHaveBeenCalled();
  });

  it("renvoie null quand le membre regardé n'est pas membre", async () => {
    const { db, betFindFirst, predictionCount, predictionFindMany } = createFakeDb({
      memberships: [membership("user-1")],
    });

    const result = await getMemberPredictionsInLeague(db, "league-1", "user-1", "user-3", {}, NOW);

    expect(result).toBeNull();
    expect(betFindFirst).not.toHaveBeenCalled();
    expect(predictionCount).not.toHaveBeenCalled();
    expect(predictionFindMany).not.toHaveBeenCalled();
  });

  it("renvoie null pour une ligue inexistante", async () => {
    const { db, betFindFirst, predictionCount, predictionFindMany } = createFakeDb({
      memberships: [],
    });

    const result = await getMemberPredictionsInLeague(
      db,
      "league-404",
      "user-1",
      "user-2",
      {},
      NOW,
    );

    expect(result).toBeNull();
    expect(betFindFirst).not.toHaveBeenCalled();
    expect(predictionCount).not.toHaveBeenCalled();
    expect(predictionFindMany).not.toHaveBeenCalled();
  });

  // Avec un betId, la recherche du pari ne doit pas partir non plus : on ne révèle rien du pari
  // à quelqu'un qui n'a pas sa place dans la ligue.
  it.each([
    ["le joueur qui regarde n'est pas membre", "league-1", "user-3", "user-2", ["user-2"]],
    ["le membre regardé n'est pas membre", "league-1", "user-1", "user-3", ["user-1"]],
    ["la ligue n'existe pas", "league-404", "user-1", "user-2", []],
  ])(
    "renvoie null sans chercher le pari ni les pronos quand %s, même avec un pari",
    async (_label, leagueId, viewerId, memberId, memberIds) => {
      const { db, betFindFirst, predictionCount, predictionFindMany } = createFakeDb({
        memberships: memberIds.map((id) => membership(id)),
        bet: { startDay: "2026-11-22", endDay: "2026-11-23" },
      });

      const result = await getMemberPredictionsInLeague(
        db,
        leagueId,
        viewerId,
        memberId,
        { betId: "bet-1" },
        NOW,
      );

      expect(result).toBeNull();
      expect(betFindFirst).not.toHaveBeenCalled();
      expect(predictionCount).not.toHaveBeenCalled();
      expect(predictionFindMany).not.toHaveBeenCalled();
    },
  );

  it("renvoie le membre, ses pronos avec leur résultat, le total et la page", async () => {
    // Match 21718170 (GSW-BOS) : statut passé à in_progress et scores retirés, pour un match
    // commencé sans vainqueur. Les deux autres matchs sont ceux de la fixture, sans modification.
    const inProgress: Game = {
      ...gameById(21718170),
      status: "in_progress",
      homeScore: null,
      visitorScore: null,
    };
    const { db } = createFakeDb({
      total: 3,
      rows: [
        { pick: "visitor", game: inProgress },
        { pick: "home", game: gameById(21718166) },
        { pick: "home", game: gameById(21718162) },
      ],
    });

    const result = await getMemberPredictionsInLeague(db, "league-1", "user-1", "user-2", {}, NOW);

    expect(result).toEqual({
      member: { id: "user-2", username: "USER-2" },
      predictions: [
        { pick: "visitor", game: inProgress, result: null },
        // CHI 145 - DEN 151 : l'extérieur gagne.
        { pick: "home", game: gameById(21718166), result: "wrong" },
        // ATL 107 - DET 97 : le domicile gagne.
        { pick: "home", game: gameById(21718162), result: "correct" },
      ],
      total: 3,
      pageCount: 1,
      page: 1,
    });
  });

  it("se rabat sur username puis name pour le pseudo du membre", async () => {
    const { db } = createFakeDb({
      memberships: [
        membership("user-1"),
        {
          userId: "user-2",
          joinedAt: JOINED_AT,
          user: { name: "marie", username: null, displayUsername: null },
        },
      ],
    });

    const result = await getMemberPredictionsInLeague(db, "league-1", "user-1", "user-2", {}, NOW);

    expect(result?.member).toEqual({ id: "user-2", username: "marie" });
  });

  describe("match pas encore commencé", () => {
    // Match 21718170 (GSW-BOS) : statut passé à scheduled et scores retirés, et « maintenant »
    // placé une heure avant son coup d'envoi.
    const scheduled = (): Game => ({
      ...gameById(21718170),
      status: "scheduled",
      homeScore: null,
      visitorScore: null,
    });
    const BEFORE_START = new Date("2026-11-23T00:30:00.000Z");

    it("cache le prono d'un autre membre, même si la base le renvoie", async () => {
      const { db } = createFakeDb({ total: 1, rows: [{ pick: "home", game: scheduled() }] });

      const result = await getMemberPredictionsInLeague(
        db,
        "league-1",
        "user-1",
        "user-2",
        {},
        BEFORE_START,
      );

      expect(result?.predictions).toEqual([]);
    });

    it("montre son propre prono", async () => {
      const { db } = createFakeDb({ total: 1, rows: [{ pick: "home", game: scheduled() }] });

      const result = await getMemberPredictionsInLeague(
        db,
        "league-1",
        "user-2",
        "user-2",
        {},
        BEFORE_START,
      );

      expect(result?.predictions).toEqual([{ pick: "home", game: scheduled(), result: null }]);
    });
  });

  it("n'exclut les matchs pas commencés, dans le count comme dans le findMany, que pour les pronos d'un autre", async () => {
    const other = createFakeDb();
    await getMemberPredictionsInLeague(other.db, "league-1", "user-1", "user-2", {}, NOW);
    const otherWhere = {
      userId: "user-2",
      game: { startsAt: { gte: SEASON_START_AT, lte: NOW } },
    };
    expect(other.predictionCount.mock.calls[0]?.[0].where).toEqual(otherWhere);
    expect(other.predictionFindMany.mock.calls[0]?.[0].where).toEqual(otherWhere);

    const self = createFakeDb({ memberships: [membership("user-2")] });
    await getMemberPredictionsInLeague(self.db, "league-1", "user-2", "user-2", {}, NOW);
    const selfWhere = { userId: "user-2", game: { startsAt: { gte: SEASON_START_AT } } };
    expect(self.predictionCount.mock.calls[0]?.[0].where).toEqual(selfWhere);
    expect(self.predictionFindMany.mock.calls[0]?.[0].where).toEqual(selfWhere);
  });

  it("ignore les matchs d'avant l'arrivée du membre dans la ligue", async () => {
    const joinedAt = new Date("2026-11-20T18:00:00.000Z");
    const { db, predictionFindMany } = createFakeDb({
      memberships: [membership("user-1"), membership("user-2", joinedAt)],
    });

    await getMemberPredictionsInLeague(db, "league-1", "user-1", "user-2", {}, NOW);

    expect(predictionFindMany.mock.calls[0]?.[0].where).toEqual({
      userId: "user-2",
      game: { startsAt: { gte: joinedAt, lte: NOW } },
    });
  });

  it("lit les pronos les plus récents d'abord, avec les champs des matchs", async () => {
    const { db, predictionFindMany } = createFakeDb();

    await getMemberPredictionsInLeague(db, "league-1", "user-1", "user-2", {}, NOW);

    const args = predictionFindMany.mock.calls[0]?.[0];
    expect(args?.select).toEqual(SEASON_PREDICTION_SELECT);
    expect(args?.orderBy).toEqual([{ game: { startsAt: "desc" } }, { game: { id: "desc" } }]);
  });

  describe("pagination", () => {
    it("lit la page demandée avec la taille demandée", async () => {
      const { db, predictionFindMany } = createFakeDb({ total: 60 });

      const result = await getMemberPredictionsInLeague(
        db,
        "league-1",
        "user-1",
        "user-2",
        { page: "2", pageSize: "25" },
        NOW,
      );

      expect(result).toMatchObject({ total: 60, pageCount: 3, page: 2 });
      expect(predictionFindMany.mock.calls[0]?.[0].skip).toBe(25);
      expect(predictionFindMany.mock.calls[0]?.[0].take).toBe(25);
    });

    it("ramène une page trop grande à la dernière page", async () => {
      const { db, predictionFindMany } = createFakeDb({ total: 23 });

      const result = await getMemberPredictionsInLeague(
        db,
        "league-1",
        "user-1",
        "user-2",
        { page: "5" },
        NOW,
      );

      expect(result).toMatchObject({ total: 23, pageCount: 3, page: 3 });
      expect(predictionFindMany.mock.calls[0]?.[0].skip).toBe(20);
      expect(predictionFindMany.mock.calls[0]?.[0].take).toBe(10);
    });

    it("prend la première page de 10 pour des valeurs invalides", async () => {
      const { db, predictionFindMany } = createFakeDb({ total: 0 });

      const result = await getMemberPredictionsInLeague(
        db,
        "league-1",
        "user-1",
        "user-2",
        { page: "abc", pageSize: "7" },
        NOW,
      );

      expect(result).toMatchObject({ predictions: [], total: 0, pageCount: 1, page: 1 });
      expect(predictionFindMany.mock.calls[0]?.[0].skip).toBe(0);
      expect(predictionFindMany.mock.calls[0]?.[0].take).toBe(10);
    });
  });

  describe("avec un pari", () => {
    const BET = { startDay: "2026-11-22", endDay: "2026-11-23" };

    it("cherche le pari dans la ligue, avec le membre parmi ses participants", async () => {
      const { db, betFindFirst } = createFakeDb({ bet: BET });

      await getMemberPredictionsInLeague(
        db,
        "league-1",
        "user-1",
        "user-2",
        { betId: "bet-1" },
        NOW,
      );

      expect(betFindFirst.mock.calls[0]?.[0].where).toEqual({
        id: "bet-1",
        leagueId: "league-1",
        participants: { some: { userId: "user-2" } },
      });
    });

    it("renvoie null pour un pari introuvable, d'une autre ligue ou sans le membre", async () => {
      const { db, predictionCount, predictionFindMany } = createFakeDb({ bet: null });

      const result = await getMemberPredictionsInLeague(
        db,
        "league-1",
        "user-1",
        "user-2",
        { betId: "bet-2" },
        NOW,
      );

      expect(result).toBeNull();
      expect(predictionCount).not.toHaveBeenCalled();
      expect(predictionFindMany).not.toHaveBeenCalled();
    });

    it("limite les pronos à la période du pari, sans tenir compte de l'arrivée du membre", async () => {
      const { db, predictionCount, predictionFindMany } = createFakeDb({
        memberships: [
          membership("user-1"),
          membership("user-2", new Date("2026-11-22T22:00:00.000Z")),
        ],
        bet: BET,
      });

      await getMemberPredictionsInLeague(
        db,
        "league-1",
        "user-1",
        "user-2",
        { betId: "bet-1" },
        NOW,
      );

      const where = {
        userId: "user-2",
        game: {
          startsAt: {
            gte: getParisDayRange("2026-11-22").start,
            lt: getParisDayRange("2026-11-23").end,
            lte: NOW,
          },
        },
      };
      expect(predictionCount.mock.calls[0]?.[0].where).toEqual(where);
      expect(predictionFindMany.mock.calls[0]?.[0].where).toEqual(where);
    });

    it("ne coupe pas les matchs à venir quand on regarde ses propres pronos", async () => {
      const { db, predictionCount, predictionFindMany } = createFakeDb({
        memberships: [membership("user-2")],
        bet: BET,
      });

      await getMemberPredictionsInLeague(
        db,
        "league-1",
        "user-2",
        "user-2",
        { betId: "bet-1" },
        NOW,
      );

      const where = {
        userId: "user-2",
        game: {
          startsAt: {
            gte: getParisDayRange("2026-11-22").start,
            lt: getParisDayRange("2026-11-23").end,
          },
        },
      };
      // toEqual ignore une clé qui vaut undefined : on vérifie aussi l'absence de lte à part.
      expect(predictionCount.mock.calls[0]?.[0].where).toEqual(where);
      expect(predictionFindMany.mock.calls[0]?.[0].where).toEqual(where);
      expect(predictionCount.mock.calls[0]?.[0].where?.game).not.toHaveProperty("startsAt.lte");
      expect(predictionFindMany.mock.calls[0]?.[0].where?.game).not.toHaveProperty("startsAt.lte");
    });

    it("sort un prono sur un match annulé déjà passé, sans résultat", async () => {
      // Match 21718162 (ATL-DET) : statut passé à canceled, date et scores de la fixture gardés.
      // Un match annulé avec un score n'existe pas en vrai : on garde les scores pour montrer
      // que c'est le statut seul qui empêche de donner un résultat.
      const canceled: Game = { ...gameById(21718162), status: "canceled" };
      const { db } = createFakeDb({
        bet: BET,
        total: 1,
        rows: [{ pick: "home", game: canceled }],
      });

      const result = await getMemberPredictionsInLeague(
        db,
        "league-1",
        "user-1",
        "user-2",
        { betId: "bet-1" },
        NOW,
      );

      expect(result?.predictions).toEqual([{ pick: "home", game: canceled, result: null }]);
    });
  });
});
