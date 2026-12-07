import { readFileSync } from "node:fs";

import {
  fetchGamesByDates,
  getBetStatus,
  getDemoPick,
  getParisDayRange,
  SEASON_START,
  type Game,
} from "@repo/core";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { DemoAccountConflictError, resetDemo, type ResetDemoInput } from "./demo";
import type { PrismaClient } from "./generated/prisma/client";

function readFixture(name: string): string {
  return readFileSync(
    new URL(`../../core/src/balldontlie/fixtures/${name}`, import.meta.url),
    "utf8",
  );
}

async function loadGames(raw: string, date: string): Promise<Game[]> {
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.resolve(new Response(raw, { status: 200 }))),
  );
  try {
    return await fetchGamesByDates([date], "test-api-key");
  } finally {
    vi.unstubAllGlobals();
  }
}

// Mêmes valeurs que apps/web/app/demo/accounts.ts : db ne dépend pas de l'appli web.
const INPUT: ResetDemoInput = {
  account: { username: "Demo", email: "demo@demo.invalid", accuracy: 58, passwordHash: "hash-1" },
  players: [
    { username: "Moussa_23", email: "moussa_23@demo.invalid", accuracy: 70 },
    { username: "Clara_Hoops", email: "clara_hoops@demo.invalid", accuracy: 65 },
    { username: "Julien_B", email: "julien_b@demo.invalid", accuracy: 60 },
    { username: "Sarah_NBA", email: "sarah_nba@demo.invalid", accuracy: 55 },
    { username: "Tom_Fadeaway", email: "tom_fadeaway@demo.invalid", accuracy: 48 },
  ],
  leagueName: "Ligue de démo",
  // Jour de la fixture games-2026-11-22.json.
  today: "2026-11-22",
};

const DEMO_USERNAMES = [
  "demo",
  "moussa_23",
  "clara_hoops",
  "julien_b",
  "sarah_nba",
  "tom_fadeaway",
];

const SEASON_START_DATE = getParisDayRange(SEASON_START).start;

// ---------------------------------------------------------------------------------------------
// Fausse base en mémoire : seules les méthodes Prisma utilisées par resetDemo existent. Toute
// autre méthode (user.deleteMany, session.deleteMany…) est absente et ferait échouer le test.

type Row = Record<string, unknown>;

interface Call {
  model: string;
  method: string;
  args: Row;
}

interface Tables {
  user: Row[];
  account: Row[];
  league: Row[];
  leagueMember: Row[];
  bet: Row[];
  betParticipant: Row[];
  prediction: Row[];
  game: Row[];
}

function isRecord(value: unknown): value is Row {
  return typeof value === "object" && value !== null && !(value instanceof Date);
}

// Égalité simple, ou opérateurs `in` et `gte` : ceux qu'utilise resetDemo.
function matches(row: Row, where: unknown): boolean {
  if (!isRecord(where)) {
    return true;
  }
  return Object.entries(where).every(([field, condition]) => {
    const value = row[field];
    if (isRecord(condition)) {
      if ("in" in condition) {
        return Array.isArray(condition.in) && condition.in.includes(value);
      }
      if ("gte" in condition) {
        return value instanceof Date && condition.gte instanceof Date && value >= condition.gte;
      }
      throw new Error(`Opérateur non simulé : ${JSON.stringify(condition)}`);
    }
    return value === condition;
  });
}

function pick(row: Row, select: unknown): Row {
  if (!isRecord(select)) {
    return { ...row };
  }
  return Object.fromEntries(Object.keys(select).map((key) => [key, row[key]]));
}

function argsOf(args: unknown): Row {
  if (!isRecord(args)) {
    throw new Error("Arguments Prisma attendus");
  }
  return args;
}

function dataOf(args: Row): Row {
  if (!isRecord(args.data)) {
    throw new Error("data attendu");
  }
  return args.data;
}

function createFakeDb(initial: Partial<Tables> = {}) {
  const tables: Tables = {
    user: [],
    account: [],
    league: [],
    leagueMember: [],
    bet: [],
    betParticipant: [],
    prediction: [],
    game: [],
    ...initial,
  };
  const calls: Call[] = [];
  let nextLeagueId = 1;
  let nextBetId = 1;

  function model(name: keyof Tables, methods: Record<string, (args: Row) => unknown>) {
    return Object.fromEntries(
      Object.entries(methods).map(([method, impl]) => [
        method,
        (rawArgs: unknown) => {
          const args = argsOf(rawArgs);
          calls.push({ model: name, method, args });
          return Promise.resolve(impl(args));
        },
      ]),
    );
  }

  function deleteMany(name: keyof Tables) {
    return (args: Row) => {
      const removed = tables[name].filter((row) => matches(row, args.where));
      tables[name] = tables[name].filter((row) => !matches(row, args.where));
      return { count: removed.length, removed };
    };
  }

  const tx = {
    user: model("user", {
      findUnique: ({ where, select }) => {
        const row = tables.user.find((user) => matches(user, where));
        return row ? pick(row, select) : null;
      },
      findMany: ({ where, select }) =>
        tables.user.filter((user) => matches(user, where)).map((user) => pick(user, select)),
      create: (args) => {
        const row = { ...dataOf(args) };
        tables.user.push(row);
        return pick(row, args.select);
      },
      update: (args) => {
        const row = tables.user.find((user) => matches(user, args.where));
        if (!row) {
          throw new Error("Compte introuvable");
        }
        Object.assign(row, dataOf(args));
        return { ...row };
      },
    }),
    account: model("account", {
      findFirst: ({ where, select }) => {
        const row = tables.account.find((account) => matches(account, where));
        return row ? pick(row, select) : null;
      },
      create: (args) => {
        const row = { ...dataOf(args) };
        tables.account.push(row);
        return row;
      },
      update: (args) => {
        const row = tables.account.find((account) => matches(account, args.where));
        if (!row) {
          throw new Error("Ligne account introuvable");
        }
        Object.assign(row, dataOf(args));
        return { ...row };
      },
    }),
    league: model("league", {
      findUnique: ({ where, select }) => {
        const row = tables.league.find((league) => matches(league, where));
        return row ? pick(row, select) : null;
      },
      create: (args) => {
        const { members, ...data } = dataOf(args);
        const id = `league-demo-${String(nextLeagueId++)}`;
        tables.league.push({ id, ...data });
        if (isRecord(members) && Array.isArray(members.create)) {
          for (const member of members.create) {
            tables.leagueMember.push({ leagueId: id, ...argsOf(member) });
          }
        }
        return { id };
      },
      deleteMany: (args) => {
        const { count, removed } = deleteMany("league")(args);
        // Cascade de la base : les adhésions, les paris et leurs inscriptions des ligues
        // supprimées disparaissent aussi.
        const removedIds = new Set(removed.map((league) => league.id));
        tables.leagueMember = tables.leagueMember.filter(
          (member) => !removedIds.has(member.leagueId),
        );
        const removedBetIds = new Set(
          tables.bet.filter((bet) => removedIds.has(bet.leagueId)).map((bet) => bet.id),
        );
        tables.bet = tables.bet.filter((bet) => !removedBetIds.has(bet.id));
        tables.betParticipant = tables.betParticipant.filter(
          (participant) => !removedBetIds.has(participant.betId),
        );
        return { count };
      },
    }),
    bet: model("bet", {
      create: (args) => {
        const { participants, ...data } = dataOf(args);
        const id = `bet-demo-${String(nextBetId++)}`;
        tables.bet.push({ id, ...data });
        if (isRecord(participants) && Array.isArray(participants.create)) {
          for (const participant of participants.create) {
            tables.betParticipant.push({ betId: id, ...argsOf(participant) });
          }
        }
        return { id };
      },
    }),
    leagueMember: model("leagueMember", {
      deleteMany: (args) => ({ count: deleteMany("leagueMember")(args).count }),
    }),
    prediction: model("prediction", {
      deleteMany: (args) => ({ count: deleteMany("prediction")(args).count }),
      createMany: (args) => {
        if (!Array.isArray(args.data)) {
          throw new Error("data doit être une liste");
        }
        const rows = args.data.map(argsOf);
        tables.prediction.push(...rows);
        return { count: rows.length };
      },
    }),
    game: model("game", {
      findMany: ({ where, select }) =>
        tables.game.filter((game) => matches(game, where)).map((game) => pick(game, select)),
    }),
  };

  const transaction = vi.fn(async (fn: (client: typeof tx) => Promise<unknown>, options: Row) => {
    calls.push({ model: "$transaction", method: "start", args: options });
    // Comme Prisma : une erreur dans la transaction annule toutes ses écritures.
    const snapshot = structuredClone(tables);
    try {
      return await fn(tx);
    } catch (error) {
      Object.assign(tables, snapshot);
      throw error;
    }
  });

  // resetDemo n'utilise que $transaction et, dedans, les méthodes simulées ci-dessus.
  const db = { $transaction: transaction } as unknown as PrismaClient;
  return { db, tables, calls, transaction };
}

let nextId = 0;
function generateId(): string {
  nextId++;
  return `id-${String(nextId)}`;
}

function idOf(tables: Tables, username: string): string {
  const id = tables.user.find((user) => user.username === username)?.id;
  if (typeof id !== "string") {
    throw new Error(`Compte ${username} absent`);
  }
  return id;
}

function betByStake(tables: Tables, stake: string): Row {
  const bet = tables.bet.find((row) => row.stake === stake);
  if (!bet) {
    throw new Error(`Pari ${stake} absent`);
  }
  return bet;
}

function participantsOf(tables: Tables, bet: Row): Row[] {
  return tables.betParticipant.filter((participant) => participant.betId === bet.id);
}

const WRITE_METHODS = new Set(["create", "createMany", "update", "deleteMany"]);

// ---------------------------------------------------------------------------------------------

let gameRows: Row[];
let finalSeasonGames: Game[];

beforeAll(async () => {
  const games = await loadGames(readFixture("games-2026-11-22.json"), "2026-11-22");
  // Finale de la NBA Cup 2025 : match réel et terminé, mais de la saison précédente.
  const previousSeason = await loadGames(readFixture("games-2025-12-16.json"), "2025-12-16");
  // Donnée dérivée (ADR 0005) : GSW-BOS (21718170) passé de « final » à « scheduled », scores
  // retirés, pour avoir un match à venir dans la saison. Les autres matchs sont inchangés.
  const derived = games.map((game) =>
    game.id === 21718170
      ? { ...game, status: "scheduled" as const, homeScore: null, visitorScore: null }
      : game,
  );
  finalSeasonGames = derived.filter((game) => game.status === "final");
  gameRows = [...derived, ...previousSeason].map((game) => ({
    id: game.id,
    startsAt: game.startsAt,
    status: game.status,
    homeScore: game.homeScore,
    visitorScore: game.visitorScore,
  }));
});

// Un vrai joueur au pseudo proche de la démo, avec un prono, une ligue créée et une adhésion.
function realPlayerData(): Partial<Tables> {
  return {
    user: [{ id: "real-1", username: "demo_fan", email: "fan@example.com", name: "Demo_Fan" }],
    account: [
      {
        id: "acc-real",
        accountId: "real-1",
        providerId: "credential",
        userId: "real-1",
        password: "h",
      },
    ],
    league: [{ id: "league-real", name: "Les Dunkers", inviteCode: "ABC234", creatorId: "real-1" }],
    leagueMember: [{ leagueId: "league-real", userId: "real-1", joinedAt: SEASON_START_DATE }],
    prediction: [{ userId: "real-1", gameId: 21718162, pick: "home" }],
  };
}

describe("resetDemo", () => {
  it("crée les comptes, la ligue et les pronos au premier passage", async () => {
    const { db, tables } = createFakeDb({ game: structuredClone(gameRows) });

    const result = await resetDemo(db, INPUT, generateId);

    expect(tables.user.map((user) => user.username)).toEqual(DEMO_USERNAMES);
    expect(tables.user[0]).toMatchObject({
      email: "demo@demo.invalid",
      name: "Demo",
      displayUsername: "Demo",
      emailVerified: false,
    });
    // 6 comptes (démo et 5 joueurs) × 6 matchs terminés de la saison (7 de la fixture, moins
    // celui rendu « à venir »).
    expect(result).toEqual({ players: 5, games: 6, predictions: 36 });
  });

  it("met à jour les comptes existants au passage suivant, sans en créer d'autres", async () => {
    const { db, tables, calls } = createFakeDb({ game: structuredClone(gameRows) });
    await resetDemo(db, INPUT, generateId);
    const idsAfterFirst = tables.user.map((user) => user.id);
    // Un visiteur a pronostiqué avec le compte de démo entre deux remises à zéro.
    tables.prediction.push({ userId: idOf(tables, "demo"), gameId: 21718170, pick: "home" });
    calls.length = 0;

    const result = await resetDemo(
      db,
      { ...INPUT, account: { ...INPUT.account, passwordHash: "hash-2" } },
      generateId,
    );

    expect(calls.filter((call) => call.model === "user" && call.method === "create")).toEqual([]);
    expect(tables.user.map((user) => user.id)).toEqual(idsAfterFirst);
    expect(tables.account).toHaveLength(1);
    expect(tables.account[0]?.password).toBe("hash-2");
    expect(tables.league).toHaveLength(1);
    expect(tables.leagueMember).toHaveLength(6);
    // Les anciens paris sont partis avec l'ancienne ligue : il ne reste que les 3 nouveaux.
    expect(tables.bet).toHaveLength(3);
    // Pizzas et Kebabs : 6 inscrits chacun ; Tournée : le créateur seul.
    expect(tables.betParticipant).toHaveLength(13);
    expect(tables.prediction).toHaveLength(36);
    expect(result).toEqual({ players: 5, games: 6, predictions: 36 });
    // Le prono du visiteur sur le match à venir est effacé, et aucun n'est regénéré dessus.
    expect(tables.prediction.some((p) => p.gameId === 21718170)).toBe(false);
  });

  it("remet le nom et le pseudo d'un compte de démo modifié", async () => {
    const { db, tables } = createFakeDb({ game: structuredClone(gameRows) });
    await resetDemo(db, INPUT, generateId);
    const demo = tables.user.find((user) => user.username === "demo");
    Object.assign(demo ?? {}, { name: "Autre", displayUsername: "Autre" });

    await resetDemo(db, INPUT, generateId);

    expect(demo).toMatchObject({ name: "Demo", username: "demo", displayUsername: "Demo" });
  });

  it("écrit la ligne account du compte de démo au format de Better Auth, et aucune pour les joueurs fictifs", async () => {
    const { db, tables } = createFakeDb({ game: structuredClone(gameRows) });

    await resetDemo(db, INPUT, generateId);

    const demoId = idOf(tables, "demo");
    expect(tables.account).toHaveLength(1);
    expect(tables.account[0]).toMatchObject({
      accountId: demoId,
      providerId: "credential",
      userId: demoId,
      password: "hash-1",
    });
  });

  it("fait créer la ligue par le premier joueur fictif, avec toutes les arrivées au début de la saison", async () => {
    const { db, tables } = createFakeDb({ game: structuredClone(gameRows) });

    await resetDemo(db, INPUT, generateId);

    expect(tables.league).toHaveLength(1);
    const league = tables.league[0];
    expect(league).toMatchObject({ name: "Ligue de démo", creatorId: idOf(tables, "moussa_23") });
    expect(league?.inviteCode).toEqual(expect.any(String));
    expect(tables.leagueMember.map((member) => member.userId)).toEqual(
      DEMO_USERNAMES.map((username) => idOf(tables, username)),
    );
    for (const member of tables.leagueMember) {
      expect(member.leagueId).toBe(league?.id);
      expect(member.joinedAt).toEqual(SEASON_START_DATE);
    }
  });

  it("crée dans la ligue de démo un pari « Pizzas » sur les 7 derniers jours, avec tous les comptes inscrits", async () => {
    const { db, tables } = createFakeDb({ game: structuredClone(gameRows) });

    await resetDemo(db, INPUT, generateId);

    const pizzas = betByStake(tables, "Pizzas");
    expect(pizzas).toMatchObject({
      leagueId: tables.league[0]?.id,
      stake: "Pizzas",
      startDay: "2026-11-16",
      endDay: "2026-11-22",
    });
    expect(participantsOf(tables, pizzas)).toEqual(
      DEMO_USERNAMES.map((username) => ({
        betId: pizzas.id,
        userId: idOf(tables, username),
      })),
    );
  });

  it("crée un pari « Kebabs » terminé la semaine précédente, avec tous les comptes inscrits", async () => {
    const { db, tables } = createFakeDb({ game: structuredClone(gameRows) });

    await resetDemo(db, INPUT, generateId);

    const kebabs = betByStake(tables, "Kebabs");
    // Minuit à Paris la veille du début.
    const createdAt = getParisDayRange("2026-11-08").start;
    expect(kebabs).toMatchObject({
      leagueId: tables.league[0]?.id,
      startDay: "2026-11-09",
      endDay: "2026-11-15",
      createdAt,
    });
    const participants = participantsOf(tables, kebabs);
    expect(participants).toEqual(
      DEMO_USERNAMES.map((username) => ({
        betId: kebabs.id,
        userId: idOf(tables, username),
        joinedAt: createdAt,
      })),
    );
    expect(getBetStatus("2026-11-09", "2026-11-15", participants.length, INPUT.today)).toBe(
      "termine",
    );
  });

  it("crée un pari « Tournée » deux semaines plus tôt, annulé faute d'inscrits", async () => {
    const { db, tables } = createFakeDb({ game: structuredClone(gameRows) });

    await resetDemo(db, INPUT, generateId);

    const tournee = betByStake(tables, "Tournée");
    const createdAt = getParisDayRange("2026-11-01").start;
    expect(tournee).toMatchObject({
      leagueId: tables.league[0]?.id,
      startDay: "2026-11-02",
      endDay: "2026-11-08",
      createdAt,
    });
    const participants = participantsOf(tables, tournee);
    expect(participants).toEqual([
      { betId: tournee.id, userId: idOf(tables, "moussa_23"), joinedAt: createdAt },
    ]);
    expect(getBetStatus("2026-11-02", "2026-11-08", participants.length, INPUT.today)).toBe(
      "annule",
    );
  });

  it("crée des paris dont les périodes ne se chevauchent pas", async () => {
    const { db, tables } = createFakeDb({ game: structuredClone(gameRows) });

    await resetDemo(db, INPUT, generateId);

    const periods = tables.bet
      .map((bet) => ({ startDay: String(bet.startDay), endDay: String(bet.endDay) }))
      .sort((a, b) => a.startDay.localeCompare(b.startDay));
    expect(periods).toHaveLength(3);
    for (let i = 1; i < periods.length; i++) {
      const previous = periods[i - 1];
      const current = periods[i];
      expect(previous && current && previous.endDay < current.startDay).toBe(true);
    }
  });

  it("classe les paris du plus récent au plus ancien par date de création", async () => {
    const { db, tables } = createFakeDb({ game: structuredClone(gameRows) });
    // La base remplit createdAt avec now() quand il est absent : ici, l'heure du test.
    const now = new Date();

    await resetDemo(db, INPUT, generateId);

    const createdAtOf = (bet: Row): number =>
      bet.createdAt instanceof Date ? bet.createdAt.getTime() : now.getTime();
    const sorted = [...tables.bet].sort((a, b) => createdAtOf(b) - createdAtOf(a));
    expect(sorted.map((bet) => bet.stake)).toEqual(["Pizzas", "Kebabs", "Tournée"]);
  });

  it("n'écrit aucun perdant en dur dans les paris", async () => {
    const { db, calls } = createFakeDb({ game: structuredClone(gameRows) });

    await resetDemo(db, INPUT, generateId);

    const betCreates = calls.filter((call) => call.model === "bet" && call.method === "create");
    expect(betCreates.map((call) => Object.keys(dataOf(call.args)).sort())).toEqual([
      ["endDay", "leagueId", "participants", "stake", "startDay"],
      ["createdAt", "endDay", "leagueId", "participants", "stake", "startDay"],
      ["createdAt", "endDay", "leagueId", "participants", "stake", "startDay"],
    ]);
  });

  it("ne pronostique que les matchs terminés de la saison, avec getDemoPick, compte de démo compris", async () => {
    const { db, tables, calls } = createFakeDb({ game: structuredClone(gameRows) });

    await resetDemo(db, INPUT, generateId);

    const gameQuery = calls.find((call) => call.model === "game" && call.method === "findMany");
    expect(gameQuery?.args.where).toEqual({
      startsAt: { gte: SEASON_START_DATE },
      status: "final",
    });
    const expected = [INPUT.account, ...INPUT.players].flatMap((player) =>
      finalSeasonGames.map((game) => ({
        userId: idOf(tables, player.username.toLowerCase()),
        gameId: game.id,
        pick: getDemoPick(player.username, player.accuracy, game),
      })),
    );
    expect(tables.prediction).toEqual(expected);
    // Ni le match rendu « à venir », ni la finale de la saison précédente.
    const gameIds = new Set(tables.prediction.map((prediction) => prediction.gameId));
    expect(gameIds.has(21718170)).toBe(false);
    expect(gameIds.size).toBe(6);
    // Compte de démo : un prono par match terminé, avec son propre taux de 58 %.
    const demoPredictions = tables.prediction.filter((p) => p.userId === idOf(tables, "demo"));
    expect(demoPredictions).toEqual(
      finalSeasonGames.map((game) => ({
        userId: idOf(tables, "demo"),
        gameId: game.id,
        pick: getDemoPick("Demo", 58, game),
      })),
    );
  });

  it("n'écrit qu'un appel createMany pour tous les pronos", async () => {
    const { db, calls } = createFakeDb({ game: structuredClone(gameRows) });

    await resetDemo(db, INPUT, generateId);

    expect(calls.filter((call) => call.method === "createMany")).toHaveLength(1);
  });

  it("crée une ligue sans pronos quand aucun match n'est terminé", async () => {
    const { db, tables } = createFakeDb({ game: [] });

    const result = await resetDemo(db, INPUT, generateId);

    expect(result).toEqual({ players: 5, games: 0, predictions: 0 });
    expect(tables.league).toHaveLength(1);
    expect(tables.prediction).toEqual([]);
  });

  it("filtre toutes les suppressions sur les ids lus à partir des pseudos exacts", async () => {
    const { db, tables, calls } = createFakeDb({ game: structuredClone(gameRows) });
    await resetDemo(db, INPUT, generateId);
    calls.length = 0;

    await resetDemo(db, INPUT, generateId);

    const idQuery = calls.find((call) => call.model === "user" && call.method === "findMany");
    expect(idQuery?.args.where).toEqual({ username: { in: DEMO_USERNAMES } });
    const ids = DEMO_USERNAMES.map((username) => idOf(tables, username));
    const deletions = calls.filter((call) => call.method === "deleteMany");
    expect(deletions.map(({ model, args }) => ({ model, where: args.where }))).toEqual([
      { model: "prediction", where: { userId: { in: ids } } },
      { model: "leagueMember", where: { userId: { in: ids } } },
      { model: "league", where: { creatorId: { in: ids } } },
    ]);
  });

  it("n'appelle aucune suppression sur user, session, game ni team", async () => {
    const { db, calls } = createFakeDb({ game: structuredClone(gameRows) });

    await resetDemo(db, INPUT, generateId);
    await resetDemo(db, INPUT, generateId);

    const forbidden = calls.filter(
      (call) =>
        ["user", "session", "game", "team"].includes(call.model) &&
        call.method.startsWith("delete"),
    );
    expect(forbidden).toEqual([]);
  });

  it("ne touche ni au prono, ni à la ligue, ni au compte d'un vrai joueur au pseudo proche", async () => {
    const initial = realPlayerData();
    const { db, tables } = createFakeDb({
      ...structuredClone(initial),
      game: structuredClone(gameRows),
    });

    await resetDemo(db, INPUT, generateId);
    await resetDemo(db, INPUT, generateId);

    expect(tables.user).toContainEqual(initial.user?.[0]);
    expect(tables.account).toContainEqual(initial.account?.[0]);
    expect(tables.league).toContainEqual(initial.league?.[0]);
    expect(tables.leagueMember).toContainEqual(initial.leagueMember?.[0]);
    expect(tables.prediction).toContainEqual(initial.prediction?.[0]);
  });

  it("lève DemoAccountConflictError sans rien écrire si le pseudo de démo appartient à un autre e-mail", async () => {
    // Un vrai joueur inscrit sous « demo » avant la réservation du pseudo.
    const realDemo = { id: "real-2", username: "demo", email: "vrai@example.com", name: "Demo" };
    const { db, tables, calls } = createFakeDb({
      user: [realDemo],
      game: structuredClone(gameRows),
    });

    await expect(resetDemo(db, INPUT, generateId)).rejects.toBeInstanceOf(DemoAccountConflictError);

    expect(calls.filter((call) => WRITE_METHODS.has(call.method))).toEqual([]);
    expect(tables.user).toEqual([realDemo]);
    expect(tables.account).toEqual([]);
  });

  it("annule toute la transaction si un joueur fictif a un autre e-mail", async () => {
    // Conflit sur le 2e compte de la liste : le compte de démo a déjà été écrit dans la transaction.
    const realClara = { id: "real-3", username: "clara_hoops", email: "clara@example.com" };
    const { db, tables, calls } = createFakeDb({
      user: [realClara],
      game: structuredClone(gameRows),
    });

    await expect(resetDemo(db, INPUT, generateId)).rejects.toBeInstanceOf(DemoAccountConflictError);

    // Toutes les écritures passent par la transaction, qui a propagé l'erreur.
    expect(calls[0]?.model).toBe("$transaction");
    expect(calls.some((call) => call.method === "deleteMany")).toBe(false);
    expect(calls.some((call) => call.model === "user" && call.method === "update")).toBe(false);
    expect(tables.user).toEqual([realClara]);
    expect(tables.account).toEqual([]);
    expect(tables.league).toEqual([]);
    expect(tables.bet).toEqual([]);
    expect(tables.prediction).toEqual([]);
  });

  it("compare l'e-mail sans tenir compte de la casse", async () => {
    // Même compte de démo, e-mail enregistré avec des majuscules.
    const { db, tables } = createFakeDb({
      user: [{ id: "demo-1", username: "demo", email: "Demo@Demo.Invalid" }],
      game: [],
    });

    await resetDemo(db, INPUT, generateId);

    expect(idOf(tables, "demo")).toBe("demo-1");
  });

  it("refuse une liste de joueurs fictifs vide, sans rien laisser en base", async () => {
    const { db, tables } = createFakeDb({ game: structuredClone(gameRows) });

    await expect(resetDemo(db, { ...INPUT, players: [] }, generateId)).rejects.toThrow(
      "au moins un joueur fictif",
    );
    expect(tables.user).toEqual([]);
    expect(tables.account).toEqual([]);
  });

  it("refuse un nom de ligue invalide avant d'ouvrir la transaction", async () => {
    const { db, transaction } = createFakeDb();

    await expect(resetDemo(db, { ...INPUT, leagueName: "ab" }, generateId)).rejects.toThrow();
    expect(transaction).not.toHaveBeenCalled();
  });

  it("ouvre une seule transaction avec un délai de 30 s", async () => {
    const { db, transaction } = createFakeDb({ game: structuredClone(gameRows) });

    await resetDemo(db, INPUT, generateId);

    expect(transaction).toHaveBeenCalledOnce();
    expect(transaction.mock.calls[0]?.[1]).toEqual({ timeout: 30_000, maxWait: 10_000 });
  });
});
