import { readFileSync } from "node:fs";

import { fetchGamesByDates, getLeagueRanking, getParisDayRange, type Game } from "@repo/core";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { createBet, getBetRanking, getBetsOfLeague, joinBet, leaveBet } from "./bets";
import { Prisma, type PrismaClient } from "./generated/prisma/client";

// getLeagueRanking garde sa vraie implémentation : on l'espionne pour lire les membres reçus.
vi.mock("@repo/core", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@repo/core")>();
  return { ...actual, getLeagueRanking: vi.fn(actual.getLeagueRanking) };
});

// Jour de Paris utilisé comme « aujourd'hui » dans tous les tests.
const TODAY = "2026-12-04";

const VALID_INPUT = {
  stake: "Le perdant paie les croissants",
  startDay: "2026-12-07",
  endDay: "2026-12-13",
};

function uniqueViolation() {
  return new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
    code: "P2002",
    clientVersion: "7.10.1",
  });
}

describe("createBet", () => {
  interface ExistingBet {
    startDay: string;
    endDay: string;
    _count: { participants: number };
  }

  interface FakeCreateOptions {
    creatorIds?: (string | null)[];
    memberIds?: string[];
    existingBets?: ExistingBet[];
  }

  function createFakeDb({
    creatorIds = ["user-1"],
    memberIds = ["user-1", "user-2"],
    existingBets = [],
  }: FakeCreateOptions = {}) {
    const queryRaw = vi.fn<
      (
        strings: TemplateStringsArray,
        ...values: unknown[]
      ) => Promise<{ creatorId: string | null }[]>
    >(() => Promise.resolve(creatorIds.map((creatorId) => ({ creatorId }))));
    const findMany = vi.fn<(args: Prisma.BetFindManyArgs) => Promise<ExistingBet[]>>(() =>
      Promise.resolve(existingBets),
    );
    const create = vi.fn<(args: Prisma.BetCreateArgs) => Promise<{ id: string }>>(() =>
      Promise.resolve({ id: "bet-1" }),
    );
    const memberFindUnique = vi.fn<
      (args: Prisma.LeagueMemberFindUniqueArgs) => Promise<{ userId: string } | null>
    >((args) => {
      const userId = args.where.leagueId_userId?.userId;
      return Promise.resolve(
        userId !== undefined && memberIds.includes(userId) ? { userId } : null,
      );
    });
    const tx = {
      $queryRaw: queryRaw,
      leagueMember: { findUnique: memberFindUnique },
      bet: { findMany, create },
    };
    const transaction = vi.fn((fn: (client: typeof tx) => Promise<unknown>) => fn(tx));
    // createBet n'utilise que $transaction et, dedans, $queryRaw, leagueMember.findUnique,
    // bet.findMany et bet.create.
    const db = { $transaction: transaction } as unknown as PrismaClient;
    return { db, queryRaw, memberFindUnique, findMany, create, transaction };
  }

  it("crée le pari quand la ligue n'en a aucun en cours", async () => {
    const { db, create } = createFakeDb();

    const result = await createBet(db, "league-1", "user-1", VALID_INPUT, TODAY);

    expect(result).toEqual({ ok: true, betId: "bet-1" });
    expect(create).toHaveBeenCalledExactlyOnceWith({
      data: {
        leagueId: "league-1",
        stake: "Le perdant paie les croissants",
        startDay: "2026-12-07",
        endDay: "2026-12-13",
      },
      select: { id: true },
    });
  });

  it("verrouille la ligue avec FOR UPDATE dans une transaction", async () => {
    const { db, queryRaw, transaction } = createFakeDb();

    await createBet(db, "league-1", "user-1", VALID_INPUT, TODAY);

    expect(transaction).toHaveBeenCalledOnce();
    const [strings, ...values] = queryRaw.mock.calls[0] ?? [];
    expect(strings?.join("?")).toContain("FOR UPDATE");
    expect(values).toEqual(["league-1"]);
  });

  it("ne lit que les paris de la ligue dont la fin n'est pas passée", async () => {
    const { db, findMany } = createFakeDb();

    await createBet(db, "league-1", "user-1", VALID_INPUT, TODAY);

    expect(findMany.mock.calls[0]?.[0].where).toEqual({
      leagueId: "league-1",
      endDay: { gte: TODAY },
    });
  });

  it("enregistre l'enjeu nettoyé de ses espaces", async () => {
    const { db, create } = createFakeDb();

    await createBet(db, "league-1", "user-1", { ...VALID_INPUT, stake: "  Une pizza  " }, TODAY);

    expect(create.mock.calls[0]?.[0].data.stake).toBe("Une pizza");
  });

  it("refuse une saisie invalide sans ouvrir de transaction", async () => {
    const { db, transaction } = createFakeDb();

    await expect(
      createBet(db, "league-1", "user-1", { ...VALID_INPUT, stake: "ab" }, TODAY),
    ).rejects.toThrow();
    expect(transaction).not.toHaveBeenCalled();
  });

  it("signale une ligue introuvable", async () => {
    const { db, findMany, create } = createFakeDb({ creatorIds: [] });

    const result = await createBet(db, "league-404", "user-1", VALID_INPUT, TODAY);

    expect(result).toEqual({ ok: false, error: "league-not-found" });
    expect(findMany).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });

  it("refuse un joueur qui n'est pas le créateur de la ligue", async () => {
    const { db, create } = createFakeDb({ creatorIds: ["user-1"] });

    const result = await createBet(db, "league-1", "user-2", VALID_INPUT, TODAY);

    expect(result).toEqual({ ok: false, error: "not-creator" });
    expect(create).not.toHaveBeenCalled();
  });

  it("refuse tout lancement dans une ligue dont le créateur a supprimé son compte", async () => {
    const { db, create } = createFakeDb({ creatorIds: [null] });

    const result = await createBet(db, "league-1", "user-1", VALID_INPUT, TODAY);

    expect(result).toEqual({ ok: false, error: "not-creator" });
    expect(create).not.toHaveBeenCalled();
  });

  it("refuse quand un pari est à venir", async () => {
    const { db, create } = createFakeDb({
      existingBets: [{ startDay: "2026-12-10", endDay: "2026-12-15", _count: { participants: 1 } }],
    });

    const result = await createBet(db, "league-1", "user-1", VALID_INPUT, TODAY);

    expect(result).toEqual({ ok: false, error: "bet-already-open" });
    expect(create).not.toHaveBeenCalled();
  });

  it("refuse quand un pari est en cours", async () => {
    const { db, create } = createFakeDb({
      existingBets: [{ startDay: "2026-12-01", endDay: "2026-12-10", _count: { participants: 3 } }],
    });

    const result = await createBet(db, "league-1", "user-1", VALID_INPUT, TODAY);

    expect(result).toEqual({ ok: false, error: "bet-already-open" });
    expect(create).not.toHaveBeenCalled();
  });

  it("refuse quand le pari en cours vit son dernier jour", async () => {
    const { db, create } = createFakeDb({
      existingBets: [{ startDay: "2026-12-01", endDay: TODAY, _count: { participants: 2 } }],
    });

    const result = await createBet(db, "league-1", "user-1", VALID_INPUT, TODAY);

    expect(result).toEqual({ ok: false, error: "bet-already-open" });
    expect(create).not.toHaveBeenCalled();
  });

  it("crée le pari quand le seul pari non terminé a été annulé faute d'inscrits", async () => {
    // Commencé le 1er décembre avec un seul inscrit : annulé, même si sa fin n'est pas passée.
    const { db, create } = createFakeDb({
      existingBets: [{ startDay: "2026-12-01", endDay: "2026-12-10", _count: { participants: 1 } }],
    });

    const result = await createBet(db, "league-1", "user-1", VALID_INPUT, TODAY);

    expect(result).toEqual({ ok: true, betId: "bet-1" });
    expect(create).toHaveBeenCalledOnce();
  });

  it("crée le pari quand un pari a été annulé faute d'aucun inscrit", async () => {
    const { db, create } = createFakeDb({
      existingBets: [{ startDay: "2026-12-04", endDay: "2026-12-06", _count: { participants: 0 } }],
    });

    const result = await createBet(db, "league-1", "user-1", VALID_INPUT, TODAY);

    expect(result).toEqual({ ok: true, betId: "bet-1" });
    expect(create).toHaveBeenCalledOnce();
  });

  describe("adhésion du joueur", () => {
    it("répond league-not-found à un non-membre d'une ligue existante", async () => {
      const { db, findMany, create } = createFakeDb({ memberIds: ["user-1"] });

      const result = await createBet(db, "league-1", "user-3", VALID_INPUT, TODAY);

      expect(result).toEqual({ ok: false, error: "league-not-found" });
      expect(findMany).not.toHaveBeenCalled();
      expect(create).not.toHaveBeenCalled();
    });

    it("répond league-not-found et non not-creator à un non-membre d'une ligue sans créateur", async () => {
      const { db, create } = createFakeDb({ creatorIds: [null], memberIds: ["user-1"] });

      const result = await createBet(db, "league-1", "user-3", VALID_INPUT, TODAY);

      expect(result).toEqual({ ok: false, error: "league-not-found" });
      expect(create).not.toHaveBeenCalled();
    });

    it("lit l'adhésion pour la bonne ligue et le bon joueur", async () => {
      const { db, memberFindUnique } = createFakeDb();

      await createBet(db, "league-1", "user-1", VALID_INPUT, TODAY);

      expect(memberFindUnique).toHaveBeenCalledOnce();
      expect(memberFindUnique.mock.calls[0]?.[0].where).toEqual({
        leagueId_userId: { leagueId: "league-1", userId: "user-1" },
      });
    });

    it("ne lit pas l'adhésion quand la ligue est introuvable", async () => {
      const { db, memberFindUnique } = createFakeDb({ creatorIds: [] });

      await createBet(db, "league-404", "user-1", VALID_INPUT, TODAY);

      expect(memberFindUnique).not.toHaveBeenCalled();
    });
  });

  describe("jour de début", () => {
    it("refuse un début fixé à aujourd'hui sans ouvrir de transaction", async () => {
      const { db, transaction } = createFakeDb();

      const result = await createBet(
        db,
        "league-1",
        "user-1",
        { ...VALID_INPUT, startDay: TODAY, endDay: "2026-12-10" },
        TODAY,
      );

      expect(result).toEqual({ ok: false, error: "start-not-allowed" });
      expect(transaction).not.toHaveBeenCalled();
    });

    it("refuse un début dans le passé sans ouvrir de transaction", async () => {
      const { db, transaction } = createFakeDb();

      const result = await createBet(
        db,
        "league-1",
        "user-1",
        { ...VALID_INPUT, startDay: "2026-12-01", endDay: "2026-12-10" },
        TODAY,
      );

      expect(result).toEqual({ ok: false, error: "start-not-allowed" });
      expect(transaction).not.toHaveBeenCalled();
    });

    it("accepte un début fixé à demain et crée le pari", async () => {
      const { db, create } = createFakeDb();

      const result = await createBet(
        db,
        "league-1",
        "user-1",
        { ...VALID_INPUT, startDay: "2026-12-05", endDay: "2026-12-05" },
        TODAY,
      );

      expect(result).toEqual({ ok: true, betId: "bet-1" });
      expect(create).toHaveBeenCalledOnce();
      expect(create.mock.calls[0]?.[0].data).toMatchObject({
        startDay: "2026-12-05",
        endDay: "2026-12-05",
      });
    });

    it("valide la saisie avant de vérifier la date", async () => {
      const { db, transaction } = createFakeDb();

      // Enjeu trop court et début dans le passé : c'est l'erreur de validation qui doit sortir.
      await expect(
        createBet(
          db,
          "league-1",
          "user-1",
          { stake: "ab", startDay: "2026-12-01", endDay: "2026-12-10" },
          TODAY,
        ),
      ).rejects.toThrow();
      expect(transaction).not.toHaveBeenCalled();
    });
  });
});

describe("joinBet et leaveBet", () => {
  interface FakeBet {
    leagueId: string;
    startDay: string;
    endDay: string;
    _count: { participants: number };
  }

  const UPCOMING_BET: FakeBet = {
    leagueId: "league-1",
    startDay: "2026-12-07",
    endDay: "2026-12-13",
    _count: { participants: 1 },
  };
  // Commencé le 1er décembre avec 3 inscrits : en cours, les inscriptions sont fermées.
  const RUNNING_BET: FakeBet = {
    leagueId: "league-1",
    startDay: "2026-12-01",
    endDay: "2026-12-10",
    _count: { participants: 3 },
  };

  interface FakeMembershipOptions {
    bet?: FakeBet | null;
    isMember?: boolean;
    isParticipant?: boolean;
    createError?: Error;
    deletedCount?: number;
  }

  function createFakeDb({
    bet = UPCOMING_BET,
    isMember = true,
    isParticipant = false,
    createError,
    deletedCount = 1,
  }: FakeMembershipOptions = {}) {
    const betFindUnique = vi.fn<(args: Prisma.BetFindUniqueArgs) => Promise<FakeBet | null>>(() =>
      Promise.resolve(bet),
    );
    const memberFindUnique = vi.fn<(args: Prisma.LeagueMemberFindUniqueArgs) => Promise<unknown>>(
      () => Promise.resolve(isMember ? { userId: "user-2" } : null),
    );
    const participantFindUnique = vi.fn<
      (args: Prisma.BetParticipantFindUniqueArgs) => Promise<unknown>
    >(() => Promise.resolve(isParticipant ? { userId: "user-2" } : null));
    const participantCreate = vi.fn<(args: Prisma.BetParticipantCreateArgs) => Promise<unknown>>(
      () => (createError ? Promise.reject(createError) : Promise.resolve({})),
    );
    const participantDeleteMany = vi.fn<
      (args: Prisma.BetParticipantDeleteManyArgs) => Promise<{ count: number }>
    >(() => Promise.resolve({ count: deletedCount }));
    // joinBet et leaveBet n'utilisent que ces méthodes : le reste de PrismaClient est inutile ici.
    const db = {
      bet: { findUnique: betFindUnique },
      leagueMember: { findUnique: memberFindUnique },
      betParticipant: {
        findUnique: participantFindUnique,
        create: participantCreate,
        deleteMany: participantDeleteMany,
      },
    } as unknown as PrismaClient;
    return { db, memberFindUnique, participantCreate, participantDeleteMany };
  }

  describe("joinBet", () => {
    it("inscrit le joueur à un pari à venir", async () => {
      const { db, participantCreate } = createFakeDb();

      const result = await joinBet(db, "bet-1", "user-2", TODAY);

      expect(result).toEqual({ ok: true, leagueId: "league-1" });
      expect(participantCreate).toHaveBeenCalledExactlyOnceWith({
        data: { betId: "bet-1", userId: "user-2" },
      });
    });

    it("vérifie l'adhésion dans la ligue du pari", async () => {
      const { db, memberFindUnique } = createFakeDb();

      await joinBet(db, "bet-1", "user-2", TODAY);

      expect(memberFindUnique.mock.calls[0]?.[0].where).toEqual({
        leagueId_userId: { leagueId: "league-1", userId: "user-2" },
      });
    });

    it("signale un pari introuvable", async () => {
      const { db, participantCreate } = createFakeDb({ bet: null });

      const result = await joinBet(db, "bet-404", "user-2", TODAY);

      expect(result).toEqual({ ok: false, error: "bet-not-found" });
      expect(participantCreate).not.toHaveBeenCalled();
    });

    it("refuse un joueur qui n'est pas membre de la ligue", async () => {
      const { db, participantCreate } = createFakeDb({ isMember: false });

      const result = await joinBet(db, "bet-1", "user-9", TODAY);

      expect(result).toEqual({ ok: false, error: "not-member" });
      expect(participantCreate).not.toHaveBeenCalled();
    });

    it("refuse l'inscription à un pari en cours", async () => {
      const { db, participantCreate } = createFakeDb({ bet: RUNNING_BET });

      const result = await joinBet(db, "bet-1", "user-2", TODAY);

      expect(result).toEqual({ ok: false, error: "bet-not-open" });
      expect(participantCreate).not.toHaveBeenCalled();
    });

    it("refuse l'inscription le premier jour du pari", async () => {
      const { db, participantCreate } = createFakeDb({
        bet: { ...UPCOMING_BET, startDay: TODAY },
      });

      const result = await joinBet(db, "bet-1", "user-2", TODAY);

      expect(result).toEqual({ ok: false, error: "bet-not-open" });
      expect(participantCreate).not.toHaveBeenCalled();
    });

    it("refuse un joueur déjà inscrit, vu à la lecture", async () => {
      const { db, participantCreate } = createFakeDb({ isParticipant: true });

      const result = await joinBet(db, "bet-1", "user-2", TODAY);

      expect(result).toEqual({ ok: false, error: "already-participant" });
      expect(participantCreate).not.toHaveBeenCalled();
    });

    it("transforme une inscription en double détectée par la base en already-participant", async () => {
      const { db } = createFakeDb({ createError: uniqueViolation() });

      const result = await joinBet(db, "bet-1", "user-2", TODAY);

      expect(result).toEqual({ ok: false, error: "already-participant" });
    });

    it("propage les autres erreurs", async () => {
      const { db } = createFakeDb({ createError: new Error("base injoignable") });

      await expect(joinBet(db, "bet-1", "user-2", TODAY)).rejects.toThrow("base injoignable");
    });
  });

  describe("leaveBet", () => {
    it("retire le joueur d'un pari à venir", async () => {
      const { db, participantDeleteMany } = createFakeDb({ isParticipant: true });

      const result = await leaveBet(db, "bet-1", "user-2", TODAY);

      expect(result).toEqual({ ok: true, leagueId: "league-1" });
      expect(participantDeleteMany).toHaveBeenCalledExactlyOnceWith({
        where: { betId: "bet-1", userId: "user-2" },
      });
    });

    it("signale un pari introuvable", async () => {
      const { db, participantDeleteMany } = createFakeDb({ bet: null });

      const result = await leaveBet(db, "bet-404", "user-2", TODAY);

      expect(result).toEqual({ ok: false, error: "bet-not-found" });
      expect(participantDeleteMany).not.toHaveBeenCalled();
    });

    it("refuse un joueur qui n'est pas membre de la ligue", async () => {
      const { db, participantDeleteMany } = createFakeDb({ isMember: false });

      const result = await leaveBet(db, "bet-1", "user-9", TODAY);

      expect(result).toEqual({ ok: false, error: "not-member" });
      expect(participantDeleteMany).not.toHaveBeenCalled();
    });

    it("refuse le retrait d'un pari en cours", async () => {
      const { db, participantDeleteMany } = createFakeDb({ bet: RUNNING_BET });

      const result = await leaveBet(db, "bet-1", "user-2", TODAY);

      expect(result).toEqual({ ok: false, error: "bet-not-open" });
      expect(participantDeleteMany).not.toHaveBeenCalled();
    });

    it("signale un joueur qui n'était pas inscrit", async () => {
      const { db } = createFakeDb({ deletedCount: 0 });

      const result = await leaveBet(db, "bet-1", "user-2", TODAY);

      expect(result).toEqual({ ok: false, error: "not-participant" });
    });
  });
});

describe("getBetsOfLeague", () => {
  const OLD_CREATED_AT = new Date("2026-11-20T18:00:00.000Z");
  const NEW_CREATED_AT = new Date("2026-12-02T18:00:00.000Z");
  const JOINED_FIRST = new Date("2026-12-02T19:00:00.000Z");
  const JOINED_SECOND = new Date("2026-12-03T08:00:00.000Z");

  function createFakeDb(isMember: boolean, betRows: unknown[]) {
    const memberFindUnique = vi.fn<(args: Prisma.LeagueMemberFindUniqueArgs) => Promise<unknown>>(
      () => Promise.resolve(isMember ? { userId: "user-1" } : null),
    );
    const betFindMany = vi.fn<(args: Prisma.BetFindManyArgs) => Promise<unknown[]>>(() =>
      Promise.resolve(betRows),
    );
    // getBetsOfLeague n'utilise que leagueMember.findUnique et bet.findMany.
    const db = {
      leagueMember: { findUnique: memberFindUnique },
      bet: { findMany: betFindMany },
    } as unknown as PrismaClient;
    return { db, memberFindUnique, betFindMany };
  }

  // La base renvoie les paris déjà triés du plus récent au plus ancien (orderBy).
  const BET_ROWS = [
    {
      id: "bet-2",
      leagueId: "league-1",
      stake: "Le perdant paie les croissants",
      startDay: "2026-12-07",
      endDay: "2026-12-13",
      createdAt: NEW_CREATED_AT,
      participants: [
        {
          betId: "bet-2",
          userId: "user-1",
          joinedAt: JOINED_FIRST,
          user: { id: "user-1", name: "cyril", username: "cyril", displayUsername: "Cyril" },
        },
        {
          betId: "bet-2",
          userId: "user-2",
          joinedAt: JOINED_SECOND,
          user: { id: "user-2", name: "marie", username: null, displayUsername: null },
        },
      ],
    },
    {
      id: "bet-1",
      leagueId: "league-1",
      stake: "Une pizza",
      startDay: "2026-11-23",
      endDay: "2026-11-29",
      createdAt: OLD_CREATED_AT,
      participants: [],
    },
  ];

  it("renvoie null à un non-membre sans lire les paris", async () => {
    const { db, betFindMany } = createFakeDb(false, BET_ROWS);

    const result = await getBetsOfLeague(db, "league-1", "user-9");

    expect(result).toBeNull();
    expect(betFindMany).not.toHaveBeenCalled();
  });

  it("demande les paris du plus récent au plus ancien et les inscrits par ordre d'arrivée", async () => {
    const { db, betFindMany } = createFakeDb(true, BET_ROWS);

    await getBetsOfLeague(db, "league-1", "user-1");

    const args = betFindMany.mock.calls[0]?.[0];
    expect(args?.where).toEqual({ leagueId: "league-1" });
    expect(args?.orderBy).toEqual({ createdAt: "desc" });
    expect(args?.include?.participants).toMatchObject({ orderBy: { joinedAt: "asc" } });
  });

  it("renvoie les paris avec leurs participants, dans l'ordre reçu", async () => {
    const { db } = createFakeDb(true, BET_ROWS);

    const result = await getBetsOfLeague(db, "league-1", "user-1");

    expect(result).toEqual([
      {
        id: "bet-2",
        stake: "Le perdant paie les croissants",
        startDay: "2026-12-07",
        endDay: "2026-12-13",
        createdAt: NEW_CREATED_AT,
        participants: [
          { id: "user-1", username: "Cyril", joinedAt: JOINED_FIRST },
          // Ni displayUsername ni username : on se rabat sur name.
          { id: "user-2", username: "marie", joinedAt: JOINED_SECOND },
        ],
      },
      {
        id: "bet-1",
        stake: "Une pizza",
        startDay: "2026-11-23",
        endDay: "2026-11-29",
        createdAt: OLD_CREATED_AT,
        participants: [],
      },
    ]);
  });

  it("renvoie une liste vide à un membre d'une ligue sans pari", async () => {
    const { db } = createFakeDb(true, []);

    expect(await getBetsOfLeague(db, "league-1", "user-1")).toEqual([]);
  });
});

describe("getBetRanking", () => {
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

  beforeEach(() => {
    vi.mocked(getLeagueRanking).mockClear();
  });

  function gameById(id: number) {
    const game = games.find((g) => g.id === id);
    if (!game) {
      throw new Error(`Match ${String(id)} absent de la fixture`);
    }
    const { status, startsAt, homeScore, visitorScore } = game;
    return { id, status, startsAt, homeScore, visitorScore };
  }

  interface FakeBetRow {
    startDay: string;
    endDay: string;
    participants: { userId: string }[];
  }

  function createFakeDb(bet: FakeBetRow | null, predictionRows: unknown[] = []) {
    const betFindFirst = vi.fn<(args: Prisma.BetFindFirstArgs) => Promise<FakeBetRow | null>>(() =>
      Promise.resolve(bet),
    );
    const predictionFindMany = vi.fn<(args: Prisma.PredictionFindManyArgs) => Promise<unknown>>(
      () => Promise.resolve(predictionRows),
    );
    // getBetRanking n'utilise que bet.findFirst et prediction.findMany.
    const db = {
      bet: { findFirst: betFindFirst },
      prediction: { findMany: predictionFindMany },
    } as unknown as PrismaClient;
    return { db, betFindFirst, predictionFindMany };
  }

  const NOVEMBER_BET: FakeBetRow = {
    startDay: "2026-11-22",
    endDay: "2026-11-23",
    participants: [{ userId: "user-1" }, { userId: "user-2" }],
  };

  it("ne lit que les pronostics des participants, sur les matchs terminés de la période", async () => {
    const { db, predictionFindMany } = createFakeDb(NOVEMBER_BET);

    await getBetRanking(db, "bet-1", "user-1");

    expect(predictionFindMany).toHaveBeenCalledOnce();
    expect(predictionFindMany.mock.calls[0]?.[0].where).toEqual({
      userId: { in: ["user-1", "user-2"] },
      game: {
        status: "final",
        startsAt: {
          gte: getParisDayRange("2026-11-22").start,
          lt: getParisDayRange("2026-11-23").end,
        },
      },
    });
  });

  it("prend les bornes en heure de Paris pour un pari qui traverse le passage à l'heure d'hiver", async () => {
    // Le 25 octobre 2026, Paris passe de UTC+2 à UTC+1.
    const { db, predictionFindMany } = createFakeDb({
      startDay: "2026-10-24",
      endDay: "2026-10-26",
      participants: [{ userId: "user-1" }, { userId: "user-2" }],
    });

    await getBetRanking(db, "bet-1", "user-1");

    const startsAt = predictionFindMany.mock.calls[0]?.[0].where?.game;
    expect(startsAt).toEqual({
      status: "final",
      startsAt: {
        // Minuit à Paris le 24 octobre (été) et le 27 octobre (hiver).
        gte: new Date("2026-10-23T22:00:00.000Z"),
        lt: new Date("2026-10-26T23:00:00.000Z"),
      },
    });
  });

  it("prend les bornes en heure de Paris pour un pari qui traverse le passage à l'heure d'été", async () => {
    // Le 28 mars 2027, Paris passe de UTC+1 à UTC+2.
    const { db, predictionFindMany } = createFakeDb({
      startDay: "2027-03-27",
      endDay: "2027-03-29",
      participants: [{ userId: "user-1" }, { userId: "user-2" }],
    });

    await getBetRanking(db, "bet-1", "user-1");

    expect(predictionFindMany.mock.calls[0]?.[0].where?.game).toEqual({
      status: "final",
      startsAt: {
        gte: new Date("2027-03-26T23:00:00.000Z"),
        lt: new Date("2027-03-29T22:00:00.000Z"),
      },
    });
  });

  it("cherche le pari seulement dans les ligues du joueur", async () => {
    const { db, betFindFirst } = createFakeDb(NOVEMBER_BET);

    await getBetRanking(db, "bet-1", "user-1");

    expect(betFindFirst.mock.calls[0]?.[0].where).toEqual({
      id: "bet-1",
      league: { members: { some: { userId: "user-1" } } },
    });
  });

  it("renvoie null pour un pari inconnu ou un joueur qui n'est pas membre de la ligue", async () => {
    const { db, predictionFindMany } = createFakeDb(null);

    expect(await getBetRanking(db, "bet-404", "user-9")).toBeNull();
    expect(predictionFindMany).not.toHaveBeenCalled();
  });

  it("renvoie un classement vide sans lire les pronostics quand personne n'est inscrit", async () => {
    const { db, predictionFindMany } = createFakeDb({ ...NOVEMBER_BET, participants: [] });

    expect(await getBetRanking(db, "bet-1", "user-1")).toEqual([]);
    expect(predictionFindMany).not.toHaveBeenCalled();
  });

  it("fait partir chaque participant du début du premier jour", async () => {
    const { db } = createFakeDb(NOVEMBER_BET);

    await getBetRanking(db, "bet-1", "user-1");

    const start = getParisDayRange("2026-11-22").start;
    expect(vi.mocked(getLeagueRanking).mock.calls[0]?.[0]).toEqual([
      { userId: "user-1", joinedAt: start },
      { userId: "user-2", joinedAt: start },
    ]);
  });

  it("classe les participants sur les vrais résultats de la fixture", async () => {
    // Résultats réels du 22 novembre 2026 : ATL 107-97 DET, MIA 123-113 OKC, CHI 145-151 DEN.
    const atlDet = gameById(21718162);
    const miaOkc = gameById(21718163);
    const chiDen = gameById(21718166);
    const { db } = createFakeDb(NOVEMBER_BET, [
      { userId: "user-1", gameId: atlDet.id, pick: "home", game: atlDet },
      { userId: "user-1", gameId: miaOkc.id, pick: "home", game: miaOkc },
      { userId: "user-1", gameId: chiDen.id, pick: "visitor", game: chiDen },
      { userId: "user-2", gameId: atlDet.id, pick: "visitor", game: atlDet },
      { userId: "user-2", gameId: miaOkc.id, pick: "home", game: miaOkc },
      { userId: "user-2", gameId: chiDen.id, pick: "home", game: chiDen },
    ]);

    const result = await getBetRanking(db, "bet-1", "user-2");

    expect(result).toEqual([
      { userId: "user-1", points: 3, predictionCount: 3, rank: 1, isTied: false },
      { userId: "user-2", points: 1, predictionCount: 3, rank: 2, isTied: false },
    ]);
  });

  it("garde dans le classement un participant sans aucun pronostic", async () => {
    const atlDet = gameById(21718162);
    const { db } = createFakeDb(NOVEMBER_BET, [
      { userId: "user-1", gameId: atlDet.id, pick: "home", game: atlDet },
    ]);

    const result = await getBetRanking(db, "bet-1", "user-1");

    expect(result).toEqual([
      { userId: "user-1", points: 1, predictionCount: 1, rank: 1, isTied: false },
      { userId: "user-2", points: 0, predictionCount: 0, rank: 2, isTied: false },
    ]);
  });
});
