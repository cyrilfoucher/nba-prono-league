import { readFileSync } from "node:fs";

import { fetchGamesByDates, getStandings, type Game } from "@repo/core";
import {
  prisma,
  type getBetRanking,
  type getBetsOfLeague,
  type getFinalGamesOfSeason,
  type getFinalPredictionsOfUsers,
  type getGamesOfDay,
  type getLeagueForMember,
  type getLeaguesOfUser,
  type getPredictionsOfUser,
  type getTeam,
  type getTeams,
  type LeagueDetail,
} from "@repo/db";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { formatTime } from "../games/format";
import { ASSISTANT_TOOL_NAMES } from "./stream-events";
import {
  ASSISTANT_TOOL_DEFINITIONS,
  createAssistantToolbox,
  createPublicToolbox,
  type ToolExecution,
} from "./tools";

const mocks = vi.hoisted(() => ({
  getGamesOfDay: vi.fn<typeof getGamesOfDay>(),
  getPredictionsOfUser: vi.fn<typeof getPredictionsOfUser>(),
  getLeagueForMember: vi.fn<typeof getLeagueForMember>(),
  getFinalPredictionsOfUsers: vi.fn<typeof getFinalPredictionsOfUsers>(),
  getBetsOfLeague: vi.fn<typeof getBetsOfLeague>(),
  getBetRanking: vi.fn<typeof getBetRanking>(),
  getFinalGamesOfSeason: vi.fn<typeof getFinalGamesOfSeason>(),
  getLeaguesOfUser: vi.fn<typeof getLeaguesOfUser>(),
  getTeam: vi.fn<typeof getTeam>(),
  getTeams: vi.fn<typeof getTeams>(),
}));

// La fabrique remplace tout le module : le vrai client Prisma n'est jamais chargé.
vi.mock("@repo/db", () => ({ ...mocks, prisma: {} }));

const USER_ID = "user-me";
const OTHER_ID = "user-other";
const LEAGUE_ID = "cmj0000000000000000000001";
// Lendemain des matchs de la fixture : ils sont tous commencés et terminés.
const NOW = new Date("2026-11-23T12:00:00.000Z");
const CTX = { userId: USER_ID, now: NOW, today: "2026-11-23" };

let games: Game[];

beforeAll(async () => {
  const raw = readFileSync(
    new URL(
      "../../../../packages/core/src/balldontlie/fixtures/games-2026-11-22.json",
      import.meta.url,
    ),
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

beforeEach(() => {
  for (const mock of Object.values(mocks)) {
    mock.mockReset();
  }
});

function firstGame(): Game {
  const game = games[0];
  if (game === undefined) {
    throw new Error("Fixture vide");
  }
  return game;
}

const LEAGUE: LeagueDetail = {
  id: LEAGUE_ID,
  name: "Les potes",
  inviteCode: "SECRET12",
  createdAt: new Date("2026-10-01T10:00:00.000Z"),
  creatorUsername: "moi",
  creatorDisplayName: "Moi",
  members: [
    {
      id: USER_ID,
      username: "Moi",
      joinedAt: new Date("2026-10-01T10:00:00.000Z"),
      isCreator: true,
    },
    {
      id: OTHER_ID,
      username: "Lui",
      joinedAt: new Date("2026-10-02T10:00:00.000Z"),
      isCreator: false,
    },
  ],
};

function execute(name: string, input: unknown): Promise<ToolExecution> {
  const toolbox = createAssistantToolbox(prisma, CTX);
  return toolbox.execute(name, input);
}

function parse(execution: ToolExecution): unknown {
  return JSON.parse(execution.content);
}

describe("définitions des outils", () => {
  it("déclare les six outils avec un schéma JSON d'objet", () => {
    expect(ASSISTANT_TOOL_DEFINITIONS.map((tool) => tool.name)).toEqual([...ASSISTANT_TOOL_NAMES]);
    for (const tool of ASSISTANT_TOOL_DEFINITIONS) {
      expect(tool.inputSchema.type).toBe("object");
      expect(tool.inputSchema).not.toHaveProperty("$schema");
    }
  });
});

describe("execute", () => {
  it("renvoie une erreur pour un outil inconnu", async () => {
    const result = await execute("delete_league", {});

    expect(result.isError).toBe(true);
    expect(parse(result)).toEqual({ error: "Outil inconnu." });
  });

  it("renvoie l'erreur du schéma pour un paramètre invalide, sans lire la base", async () => {
    const result = await execute("games_of_day", { date: "demain" });

    expect(result.isError).toBe(true);
    expect(parse(result)).toEqual({ error: "La date doit être au format AAAA-MM-JJ" });
    expect(mocks.getGamesOfDay).not.toHaveBeenCalled();
  });

  it("refuse un paramètre glissé dans un outil sans paramètre", async () => {
    const result = await execute("my_leagues", { userId: OTHER_ID });

    expect(result.isError).toBe(true);
    expect(mocks.getLeaguesOfUser).not.toHaveBeenCalled();
  });

  it("renvoie une erreur générique si la base échoue, sans lever d'exception", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.getTeams.mockRejectedValue(new Error("connexion perdue à postgres://secret"));

    const result = await execute("teams", {});

    expect(result).toEqual({
      content: JSON.stringify({ error: "Erreur interne." }),
      isError: true,
    });
  });
});

describe("games_of_day", () => {
  it("lit uniquement les pronos du joueur connecté et calcule son résultat", async () => {
    const game = firstGame();
    mocks.getGamesOfDay.mockResolvedValue([{ ...game, advice: null }]);
    mocks.getPredictionsOfUser.mockResolvedValue([
      { gameId: game.id, pick: "home", createdAt: NOW, updatedAt: null },
    ]);

    const result = await execute("games_of_day", { date: "2026-11-22" });

    expect(mocks.getPredictionsOfUser).toHaveBeenCalledWith(expect.anything(), USER_ID, [game.id]);
    expect(result.isError).toBe(false);
    // Atlanta 107 - 97 Detroit : le prono « domicile » est juste.
    expect(parse(result)).toMatchObject({
      games: [
        { gameId: game.id, myPick: "Atlanta Hawks", myResult: "correct", predictionOpen: false },
      ],
    });
  });
});

describe("outils publics", () => {
  it("expose seulement games_of_day, standings, teams et team_stats, avec les schémas de l'assistant", () => {
    const { tools } = createPublicToolbox(prisma);

    expect(tools.map((tool) => tool.name)).toEqual([
      "games_of_day",
      "standings",
      "teams",
      "team_stats",
    ]);
    const assistantNames = ASSISTANT_TOOL_DEFINITIONS.map((tool) => tool.name);
    for (const tool of tools) {
      expect(assistantNames).toContain(tool.name);
    }
  });

  it("renvoie les matchs et scores sans lire ni renvoyer de prono", async () => {
    const game = firstGame();
    mocks.getGamesOfDay.mockResolvedValue([{ ...game, advice: null }]);

    const result = await createPublicToolbox(prisma).execute("games_of_day", {
      date: "2026-11-22",
    });

    expect(result.isError).toBe(false);
    expect(mocks.getPredictionsOfUser).not.toHaveBeenCalled();
    // Égalité stricte : aucun champ de prono (myPick, myResult, predictionOpen) ne s'y ajoute.
    expect(parse(result)).toEqual({
      date: "2026-11-22",
      games: [
        {
          gameId: game.id,
          time: formatTime(game.startsAt),
          status: game.status,
          homeTeam: {
            teamId: game.homeTeam.id,
            name: game.homeTeam.name,
            abbreviation: game.homeTeam.abbreviation,
          },
          visitorTeam: {
            teamId: game.visitorTeam.id,
            name: game.visitorTeam.name,
            abbreviation: game.visitorTeam.abbreviation,
          },
          homeScore: game.homeScore,
          visitorScore: game.visitorScore,
        },
      ],
    });
  });

  it("refuse les outils liés à un joueur comme des outils inconnus", async () => {
    const toolbox = createPublicToolbox(prisma);

    for (const name of ["my_leagues", "league_ranking"]) {
      const result = await toolbox.execute(name, {});

      expect(parse(result)).toEqual({ error: "Outil inconnu." });
    }
    expect(mocks.getLeaguesOfUser).not.toHaveBeenCalled();
    expect(mocks.getLeagueForMember).not.toHaveBeenCalled();
  });
});

describe("league_ranking", () => {
  it("répond « Ligue introuvable » si le joueur n'est pas membre, comme pour une ligue inexistante", async () => {
    mocks.getLeagueForMember.mockResolvedValue(null);

    const result = await execute("league_ranking", { leagueId: LEAGUE_ID });

    expect(mocks.getLeagueForMember).toHaveBeenCalledWith(expect.anything(), LEAGUE_ID, USER_ID);
    expect(result.isError).toBe(true);
    expect(parse(result)).toEqual({ error: "Ligue introuvable." });
    expect(mocks.getFinalPredictionsOfUsers).not.toHaveBeenCalled();
  });

  it("renvoie le classement avec les pseudos, sans identifiant ni code d'invitation", async () => {
    const game = firstGame();
    mocks.getLeagueForMember.mockResolvedValue(LEAGUE);
    mocks.getFinalPredictionsOfUsers.mockResolvedValue({
      predictions: [
        { userId: USER_ID, gameId: game.id, pick: "home" },
        { userId: OTHER_ID, gameId: game.id, pick: "visitor" },
      ],
      games: [game],
    });
    mocks.getBetsOfLeague.mockResolvedValue([]);

    const result = await execute("league_ranking", { leagueId: LEAGUE_ID });

    expect(result.isError).toBe(false);
    expect(parse(result)).toMatchObject({
      name: "Les potes",
      ranking: [
        { rank: 1, username: "Moi", isMe: true, points: 1 },
        { rank: 2, username: "Lui", isMe: false, points: 0 },
      ],
      latestBet: null,
    });
    expect(result.content).not.toContain(USER_ID);
    expect(result.content).not.toContain(OTHER_ID);
    expect(result.content).not.toContain("SECRET12");
  });

  it("ajoute le classement du pari en cours avec ses perdants provisoires", async () => {
    mocks.getLeagueForMember.mockResolvedValue(LEAGUE);
    mocks.getFinalPredictionsOfUsers.mockResolvedValue({ predictions: [], games: [] });
    mocks.getBetsOfLeague.mockResolvedValue([
      {
        id: "bet-1",
        stake: "Les croissants",
        startDay: "2026-11-20",
        endDay: "2026-11-30",
        createdAt: NOW,
        participants: [
          { id: USER_ID, username: "Moi", joinedAt: NOW },
          { id: OTHER_ID, username: "Lui", joinedAt: NOW },
        ],
      },
    ]);
    mocks.getBetRanking.mockResolvedValue([
      { userId: OTHER_ID, points: 3, predictionCount: 4, rank: 1, isTied: false },
      { userId: USER_ID, points: 1, predictionCount: 4, rank: 2, isTied: false },
    ]);

    const result = await execute("league_ranking", { leagueId: LEAGUE_ID });

    expect(mocks.getBetRanking).toHaveBeenCalledWith(expect.anything(), "bet-1", USER_ID);
    expect(parse(result)).toMatchObject({
      latestBet: {
        stake: "Les croissants",
        status: "en-cours",
        ranking: [
          { username: "Lui", rank: 1 },
          { username: "Moi", rank: 2, isMe: true, isLoser: true },
        ],
      },
    });
  });
});

describe("team_stats", () => {
  it("répond « Équipe introuvable » pour un identifiant inconnu", async () => {
    mocks.getTeam.mockResolvedValue(null);

    const result = await execute("team_stats", { teamId: 999 });

    expect(parse(result)).toEqual({ error: "Équipe introuvable." });
    expect(mocks.getFinalGamesOfSeason).not.toHaveBeenCalled();
  });

  it("calcule le bilan de l'équipe sur les matchs terminés de la saison", async () => {
    const game = firstGame();
    mocks.getTeam.mockResolvedValue(game.homeTeam);
    mocks.getFinalGamesOfSeason.mockResolvedValue(games);

    const result = await execute("team_stats", { teamId: game.homeTeam.id });

    expect(result.isError).toBe(false);
    expect(parse(result)).toMatchObject({
      team: { teamId: game.homeTeam.id, name: "Atlanta Hawks" },
      record: { wins: 1, losses: 0 },
      homeRecord: { wins: 1, losses: 0 },
      conferenceRank: 1,
      // Attendu calculé par getStandings, sans recopier la règle de classement.
      leagueRank: getStandings(games).findIndex((entry) => entry.team.id === game.homeTeam.id) + 1,
    });
  });
});

describe("standings", () => {
  function expectedStandings(conference?: "East" | "West") {
    return getStandings(games, conference).map((standing, index) => ({
      rank: index + 1,
      name: standing.team.name,
      wins: standing.wins,
      losses: standing.losses,
      gamesBehind: standing.gamesBehind,
    }));
  }

  it("renvoie le classement de toute la NBA sans conférence", async () => {
    mocks.getFinalGamesOfSeason.mockResolvedValue(games);

    const result = await execute("standings", {});

    expect(result.isError).toBe(false);
    expect(parse(result)).toEqual({ conference: null, standings: expectedStandings() });
    // 7 matchs dans la fixture : 14 équipes différentes.
    expect(expectedStandings()).toHaveLength(14);
  });

  it("renvoie le classement d'une conférence", async () => {
    mocks.getFinalGamesOfSeason.mockResolvedValue(games);

    const result = await execute("standings", { conference: "West" });

    expect(parse(result)).toEqual({ conference: "West", standings: expectedStandings("West") });
    expect(expectedStandings("West").length).toBeLessThan(expectedStandings().length);
  });

  it("ne renvoie que le rang, le nom, le bilan et le retard de chaque équipe", async () => {
    mocks.getFinalGamesOfSeason.mockResolvedValue(games);

    const result = await execute("standings", { conference: "East" });

    expect(result.content).not.toContain("winPercentage");
    expect(result.content).not.toContain("abbreviation");
  });

  it.each([
    ["une conférence invalide", { conference: "North" }],
    ["une clé en trop", { conference: "East", teamId: 1 }],
  ])("renvoie une erreur à l'IA pour %s, sans lire la base", async (_label, input) => {
    const result = await execute("standings", input);

    expect(result.isError).toBe(true);
    expect(parse(result)).toHaveProperty("error");
    expect(mocks.getFinalGamesOfSeason).not.toHaveBeenCalled();
  });
});

describe("my_leagues", () => {
  it("renvoie les ligues du joueur connecté sans code d'invitation", async () => {
    mocks.getLeaguesOfUser.mockResolvedValue([
      {
        id: LEAGUE_ID,
        name: "Les potes",
        inviteCode: "SECRET12",
        createdAt: NOW,
        isCreator: true,
        memberCount: 2,
      },
    ]);

    const result = await execute("my_leagues", {});

    expect(mocks.getLeaguesOfUser).toHaveBeenCalledWith(expect.anything(), USER_ID);
    expect(parse(result)).toEqual([
      { leagueId: LEAGUE_ID, name: "Les potes", memberCount: 2, isCreator: true },
    ]);
  });
});

describe("teams", () => {
  it("renvoie les équipes avec leur identifiant", async () => {
    mocks.getTeams.mockResolvedValue([firstGame().homeTeam]);

    const result = await execute("teams", {});

    expect(parse(result)).toEqual([
      { teamId: 1, name: "Atlanta Hawks", abbreviation: "ATL", conference: "East" },
    ]);
  });
});
