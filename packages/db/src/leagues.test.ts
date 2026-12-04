import { getParisDayRange, MAX_LEAGUE_MEMBERS, SEASON_START } from "@repo/core";
import { describe, expect, it, vi } from "vitest";

import { Prisma, type PrismaClient } from "./generated/prisma/client";
import {
  createLeague,
  getLeagueByInviteCode,
  getLeagueCreatorUsername,
  getLeagueForMember,
  getLeaguesOfUser,
  getLeagueStandingsOfUser,
  joinLeague,
} from "./leagues";

const CREATED_AT = new Date("2026-11-30T15:00:00.000Z");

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

    const result = await joinLeague(db, "user-2", "ABC234");

    expect(result).toEqual({ ok: true, leagueId: "league-1" });
    expect(create).toHaveBeenCalledWith({ data: { leagueId: "league-1", userId: "user-2" } });
  });

  it("verrouille la ligue avec FOR UPDATE et cherche le code normalisé", async () => {
    const { db, queryRaw, transaction } = createFakeDb({ leagueIds: ["league-1"] });

    await joinLeague(db, "user-2", " abc 234 ");

    expect(transaction).toHaveBeenCalledOnce();
    const [strings, ...values] = queryRaw.mock.calls[0] ?? [];
    expect(strings?.join("?")).toContain("FOR UPDATE");
    expect(values).toEqual(["ABC234"]);
  });

  it("signale un code qui ne correspond à aucune ligue", async () => {
    const { db, create } = createFakeDb({ leagueIds: [] });

    const result = await joinLeague(db, "user-2", "ZZZZZZ");

    expect(result).toEqual({ ok: false, error: "league-not-found" });
    expect(create).not.toHaveBeenCalled();
  });

  it("refuse un joueur déjà membre", async () => {
    const { db, create } = createFakeDb({ leagueIds: ["league-1"], isAlreadyMember: true });

    const result = await joinLeague(db, "user-2", "ABC234");

    expect(result).toEqual({ ok: false, error: "already-member" });
    expect(create).not.toHaveBeenCalled();
  });

  it("refuse l'adhésion quand la ligue est pleine", async () => {
    const { db, create } = createFakeDb({
      leagueIds: ["league-1"],
      memberCount: MAX_LEAGUE_MEMBERS,
    });

    const result = await joinLeague(db, "user-2", "ABC234");

    expect(result).toEqual({ ok: false, error: "league-full" });
    expect(create).not.toHaveBeenCalled();
  });

  it("accepte le joueur qui prend la dernière place", async () => {
    const { db } = createFakeDb({ leagueIds: ["league-1"], memberCount: MAX_LEAGUE_MEMBERS - 1 });

    const result = await joinLeague(db, "user-2", "ABC234");

    expect(result).toEqual({ ok: true, leagueId: "league-1" });
  });

  it("transforme une adhésion en double détectée par la base en already-member", async () => {
    const { db } = createFakeDb({ leagueIds: ["league-1"], createError: uniqueViolation() });

    const result = await joinLeague(db, "user-2", "ABC234");

    expect(result).toEqual({ ok: false, error: "already-member" });
  });

  it("propage les autres erreurs", async () => {
    const { db } = createFakeDb({
      leagueIds: ["league-1"],
      createError: new Error("base injoignable"),
    });

    await expect(joinLeague(db, "user-2", "ABC234")).rejects.toThrow("base injoignable");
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
      creator: creatorId === null ? null : { username: "cyril" },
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
      select: { username: true },
    });
    // displayUsername vaut « Cyril » : seule la colonne username est renvoyée.
    expect(result?.creatorUsername).toBe("cyril");
  });

  it("renvoie creatorUsername à null quand le créateur a supprimé son compte", async () => {
    const { db } = createFakeDb(leagueRow(null));

    const result = await getLeagueForMember(db, "league-1", "user-2");

    expect(result?.creatorUsername).toBeNull();
  });

  it("indique isCreator à false pour tous les membres d'une ligue sans créateur", async () => {
    const { db } = createFakeDb(leagueRow(null));

    const result = await getLeagueForMember(db, "league-1", "user-2");

    expect(result?.members.map((member) => member.isCreator)).toEqual([false, false]);
  });
});

describe("getLeagueByInviteCode", () => {
  function createFakeDb(row: unknown) {
    const findUnique = vi.fn<(args: Prisma.LeagueFindUniqueArgs) => Promise<unknown>>(() =>
      Promise.resolve(row),
    );
    // getLeagueByInviteCode n'utilise que league.findUnique : le reste de PrismaClient est inutile ici.
    const db = { league: { findUnique } } as unknown as PrismaClient;
    return { db, findUnique };
  }

  it("renvoie le nom et le nombre de membres de la ligue", async () => {
    const { db } = createFakeDb({ id: "league-1", name: "Les Dunkers", _count: { members: 7 } });

    const result = await getLeagueByInviteCode(db, "ABC234");

    expect(result).toEqual({ id: "league-1", name: "Les Dunkers", memberCount: 7 });
  });

  it("cherche le code normalisé", async () => {
    const { db, findUnique } = createFakeDb(null);

    await getLeagueByInviteCode(db, " abc 234 ");

    expect(findUnique.mock.calls[0]?.[0].where).toEqual({ inviteCode: "ABC234" });
  });

  it("renvoie null pour un code inconnu", async () => {
    const { db } = createFakeDb(null);

    const result = await getLeagueByInviteCode(db, "ZZZZZZ");

    expect(result).toBeNull();
  });
});

describe("getLeagueCreatorUsername", () => {
  function createFakeDb(row: unknown) {
    const findUnique = vi.fn<(args: Prisma.LeagueFindUniqueArgs) => Promise<unknown>>(() =>
      Promise.resolve(row),
    );
    // getLeagueCreatorUsername n'utilise que league.findUnique.
    const db = { league: { findUnique } } as unknown as PrismaClient;
    return { db, findUnique };
  }

  it("renvoie le pseudo du créateur de la ligue", async () => {
    const { db } = createFakeDb({ creator: { username: "moussa_23" } });

    const result = await getLeagueCreatorUsername(db, "ABC234");

    expect(result).toBe("moussa_23");
  });

  it("cherche le code normalisé et ne lit que le pseudo du créateur", async () => {
    const { db, findUnique } = createFakeDb(null);

    await getLeagueCreatorUsername(db, " abc 234 ");

    expect(findUnique).toHaveBeenCalledExactlyOnceWith({
      where: { inviteCode: "ABC234" },
      select: { creator: { select: { username: true } } },
    });
  });

  it("renvoie null pour un code qui ne correspond à aucune ligue", async () => {
    const { db } = createFakeDb(null);

    expect(await getLeagueCreatorUsername(db, "ZZZZZZ")).toBeNull();
  });

  it("renvoie null pour une ligue dont le créateur a supprimé son compte", async () => {
    // creatorId passe à null à la suppression du compte (onDelete: SetNull).
    const { db } = createFakeDb({ creator: null });

    expect(await getLeagueCreatorUsername(db, "ABC234")).toBeNull();
  });

  it("renvoie null pour un créateur sans pseudo", async () => {
    const { db } = createFakeDb({ creator: { username: null } });

    expect(await getLeagueCreatorUsername(db, "ABC234")).toBeNull();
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
