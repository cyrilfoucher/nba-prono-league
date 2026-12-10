import {
  gamesOfDayToolInputSchema,
  getBetLosers,
  getBetStatus,
  getHomeAwayRecord,
  getLeagueRanking,
  getPredictionResult,
  getProvisionalBetLosers,
  getRecentForm,
  getRecord,
  getStandings,
  isPredictionOpen,
  leagueRankingToolInputSchema,
  myLeaguesToolInputSchema,
  RECENT_FORM_GAMES,
  standingsToolInputSchema,
  teamStatsToolInputSchema,
  teamsToolInputSchema,
  type Game,
  type GameSide,
  type RankingEntry,
  type Standing,
  type Team,
} from "@repo/core";
import {
  getBetRanking,
  getBetsOfLeague,
  getFinalGamesOfSeason,
  getFinalPredictionsOfUsers,
  getGamesOfDay,
  getLeagueForMember,
  getLeaguesOfUser,
  getPredictionsOfUser,
  getTeam,
  getTeams,
  type PrismaClient,
} from "@repo/db";
import { z } from "zod";

import { describeError } from "../describe-error";
import { formatTime } from "../games/format";
import type { AssistantToolDefinition } from "./assistant-provider";
import type { AssistantToolName } from "./stream-events";

// Identité du joueur connecté, lue dans la session : jamais fournie par l'IA.
export interface AssistantToolContext {
  userId: string;
  now: Date;
  // Jour de Paris (AAAA-MM-JJ).
  today: string;
}

type ToolOutput = { ok: true; data: unknown } | { ok: false; error: string };

export interface ToolExecution {
  content: string;
  isError: boolean;
}

export interface AssistantToolbox {
  definitions: AssistantToolDefinition[];
  // Ne lève jamais d'exception : toute erreur est renvoyée à l'IA comme résultat d'outil.
  execute(name: string, input: unknown): Promise<ToolExecution>;
}

export interface PublicToolSpec {
  name: AssistantToolName;
  description: string;
  schema: z.ZodType;
}

// Outils sans identité, pour le serveur MCP : aucune donnée liée à un joueur.
export interface PublicToolbox {
  tools: PublicToolSpec[];
  // Ne lève jamais d'exception : toute erreur est renvoyée comme résultat d'outil.
  execute(name: string, input: unknown): Promise<ToolExecution>;
}

// Ctx : identité du joueur pour l'assistant, unknown pour un outil public qui n'en lit aucune.
// run est une propriété, pas une méthode : TypeScript vérifie alors Ctx strictement, et refuse
// dans PUBLIC_TOOLS un outil qui lit l'identité du joueur.
interface Tool<Ctx> {
  name: AssistantToolName;
  description: string;
  schema: z.ZodType;
  run: (db: PrismaClient, ctx: Ctx, input: unknown) => Promise<ToolOutput>;
}

// Le schéma de core valide les paramètres de l'IA avant run : run reçoit un input déjà typé.
function defineTool<Ctx, Input>(tool: {
  name: AssistantToolName;
  description: string;
  schema: z.ZodType<Input>;
  run: (db: PrismaClient, ctx: Ctx, input: Input) => Promise<ToolOutput>;
}): Tool<Ctx> {
  return {
    name: tool.name,
    description: tool.description,
    schema: tool.schema,
    async run(db, ctx, input) {
      const parsed = tool.schema.safeParse(input);
      if (!parsed.success) {
        return { ok: false, error: parsed.error.issues[0]?.message ?? "Paramètres invalides" };
      }
      return tool.run(db, ctx, parsed.data);
    },
  };
}

function teamView(team: Team) {
  return { teamId: team.id, name: team.name, abbreviation: team.abbreviation };
}

function sideName(side: GameSide, homeTeam: Team, visitorTeam: Team): string {
  return side === "home" ? homeTeam.name : visitorTeam.name;
}

function publicGameView(game: Game) {
  return {
    gameId: game.id,
    time: formatTime(game.startsAt),
    status: game.status,
    homeTeam: teamView(game.homeTeam),
    visitorTeam: teamView(game.visitorTeam),
    homeScore: game.homeScore,
    visitorScore: game.visitorScore,
  };
}

const publicGamesOfDayTool = defineTool({
  name: "games_of_day",
  description: "Matchs d'un jour de Paris : équipes, heure de Paris, statut et score.",
  schema: gamesOfDayToolInputSchema,
  async run(db, _ctx, { date }) {
    const games = await getGamesOfDay(db, date);
    return { ok: true, data: { date, games: games.map(publicGameView) } };
  },
});

const gamesOfDayTool = defineTool({
  name: "games_of_day",
  description:
    "Matchs d'un jour de Paris : équipes, heure de Paris, statut, score, conseil de l'IA, et pronostic du joueur connecté avec son résultat.",
  schema: gamesOfDayToolInputSchema,
  async run(db, ctx: AssistantToolContext, { date }) {
    const games = await getGamesOfDay(db, date);
    // Seuls les pronos du joueur connecté sont lus : ceux des autres ne quittent pas la base.
    const predictions = await getPredictionsOfUser(
      db,
      ctx.userId,
      games.map((game) => game.id),
    );
    const pickByGame = new Map(predictions.map((p) => [p.gameId, p.pick]));
    return {
      ok: true,
      data: {
        date,
        games: games.map((game) => {
          const pick = pickByGame.get(game.id);
          return {
            ...publicGameView(game),
            predictionOpen: isPredictionOpen(game, ctx.now),
            myPick: pick === undefined ? null : sideName(pick, game.homeTeam, game.visitorTeam),
            myResult: pick === undefined ? null : getPredictionResult(game, pick),
            aiAdvice:
              game.advice === null
                ? null
                : {
                    winner: sideName(game.advice.winner, game.homeTeam, game.visitorTeam),
                    confidence: game.advice.confidence,
                    explanation: game.advice.explanation,
                  },
          };
        }),
      },
    };
  },
});

function rankingView(
  ranking: RankingEntry[],
  usernames: Map<string, string>,
  userId: string,
  loserIds: string[] = [],
) {
  return ranking.map((entry) => ({
    rank: entry.rank,
    isTied: entry.isTied,
    username: usernames.get(entry.userId) ?? "Joueur inconnu",
    isMe: entry.userId === userId,
    points: entry.points,
    predictionCount: entry.predictionCount,
    ...(loserIds.includes(entry.userId) ? { isLoser: true } : {}),
  }));
}

async function loadLatestBet(
  db: PrismaClient,
  leagueId: string,
  ctx: AssistantToolContext,
  usernames: Map<string, string>,
) {
  // Du plus récent au plus ancien : le premier est le pari en cours ou le dernier joué.
  const [bet] = (await getBetsOfLeague(db, leagueId, ctx.userId)) ?? [];
  if (bet === undefined) {
    return null;
  }
  const status = getBetStatus(bet.startDay, bet.endDay, bet.participants.length, ctx.today);
  const view = {
    stake: bet.stake,
    startDay: bet.startDay,
    endDay: bet.endDay,
    status,
    participants: bet.participants.map((participant) => participant.username),
  };
  if (status !== "en-cours" && status !== "termine") {
    return view;
  }
  // Un joueur parti de la ligue reste au classement du pari, avec son pseudo.
  const betUsernames = new Map(usernames);
  for (const participant of bet.participants) {
    betUsernames.set(participant.id, participant.username);
  }
  const ranking = (await getBetRanking(db, bet.id, ctx.userId)) ?? [];
  const loserIds = status === "termine" ? getBetLosers(ranking) : getProvisionalBetLosers(ranking);
  return { ...view, ranking: rankingView(ranking, betUsernames, ctx.userId, loserIds) };
}

const leagueRankingTool = defineTool({
  name: "league_ranking",
  description:
    "Classement d'une ligue du joueur connecté (points, nombre de pronostics terminés) et son pari le plus récent avec son classement. L'identifiant vient de my_leagues.",
  schema: leagueRankingToolInputSchema,
  async run(db, ctx: AssistantToolContext, { leagueId }) {
    // Même réponse pour une ligue inexistante et pour un non-membre : rien n'est révélé.
    const league = await getLeagueForMember(db, leagueId, ctx.userId);
    if (league === null) {
      return { ok: false, error: "Ligue introuvable." };
    }
    const members = league.members.map((member) => ({
      userId: member.id,
      joinedAt: member.joinedAt,
    }));
    // Uniquement des matchs terminés, donc commencés : aucun prono caché n'est lu.
    const { predictions, games } = await getFinalPredictionsOfUsers(
      db,
      members.map((member) => member.userId),
    );
    const usernames = new Map(league.members.map((member) => [member.id, member.username]));
    return {
      ok: true,
      data: {
        name: league.name,
        memberCount: league.members.length,
        ranking: rankingView(getLeagueRanking(members, predictions, games), usernames, ctx.userId),
        latestBet: await loadLatestBet(db, league.id, ctx, usernames),
      },
    };
  },
});

// Rang = position dans le classement trié par getStandings ; null si l'équipe n'a pas encore joué.
function findRank(standings: Standing[], teamId: number): number | null {
  const index = standings.findIndex((standing) => standing.team.id === teamId);
  return index === -1 ? null : index + 1;
}

const teamStatsTool = defineTool({
  name: "team_stats",
  description: `Statistiques de la saison régulière en cours d'une équipe : bilan, forme sur les ${String(RECENT_FORM_GAMES)} derniers matchs, bilan à domicile et à l'extérieur, rang dans sa conférence et dans toute la NBA. L'identifiant vient de teams.`,
  schema: teamStatsToolInputSchema,
  async run(db, _ctx, { teamId }) {
    const team = await getTeam(db, teamId);
    if (team === null) {
      return { ok: false, error: "Équipe introuvable." };
    }
    const games = await getFinalGamesOfSeason(db);
    const conferenceStandings = getStandings(games, team.conference);
    const standing = conferenceStandings.find((entry) => entry.team.id === team.id);
    const { home, away } = getHomeAwayRecord(games, team.id);
    return {
      ok: true,
      data: {
        team: { ...teamView(team), conference: team.conference },
        record: getRecord(games, team.id),
        recentForm: {
          games: RECENT_FORM_GAMES,
          ...getRecentForm(games, team.id, RECENT_FORM_GAMES),
        },
        homeRecord: home,
        awayRecord: away,
        conferenceRank: findRank(conferenceStandings, team.id),
        leagueRank: findRank(getStandings(games), team.id),
        gamesBehind: standing === undefined ? null : standing.gamesBehind,
      },
    };
  },
});

const standingsTool = defineTool({
  name: "standings",
  description:
    "Classement NBA de la saison régulière en cours : toute la NBA sans paramètre, ou une conférence (East ou West). Pour chaque équipe : rang, nom, victoires, défaites et retard sur le premier.",
  schema: standingsToolInputSchema,
  async run(db, _ctx, { conference }) {
    const games = await getFinalGamesOfSeason(db);
    const standings =
      conference === undefined ? getStandings(games) : getStandings(games, conference);
    return {
      ok: true,
      data: {
        conference: conference ?? null,
        standings: standings.map((standing, index) => ({
          rank: index + 1,
          name: standing.team.name,
          wins: standing.wins,
          losses: standing.losses,
          gamesBehind: standing.gamesBehind,
        })),
      },
    };
  },
});

const myLeaguesTool = defineTool({
  name: "my_leagues",
  description: "Ligues du joueur connecté, avec leur identifiant, à utiliser avec league_ranking.",
  schema: myLeaguesToolInputSchema,
  async run(db, ctx: AssistantToolContext) {
    const leagues = await getLeaguesOfUser(db, ctx.userId);
    return {
      ok: true,
      // Pas de code d'invitation : l'assistant n'en a pas besoin.
      data: leagues.map((league) => ({
        leagueId: league.id,
        name: league.name,
        memberCount: league.memberCount,
        isCreator: league.isCreator,
      })),
    };
  },
});

const teamsTool = defineTool({
  name: "teams",
  description:
    "Les 30 équipes NBA avec leur identifiant, à utiliser avec team_stats pour trouver une équipe par son nom.",
  schema: teamsToolInputSchema,
  async run(db) {
    const teams = await getTeams(db);
    return {
      ok: true,
      data: teams.map((team) => ({ ...teamView(team), conference: team.conference })),
    };
  },
});

const TOOLS: Tool<AssistantToolContext>[] = [
  gamesOfDayTool,
  leagueRankingTool,
  teamStatsTool,
  standingsTool,
  myLeaguesTool,
  teamsTool,
];

const PUBLIC_TOOLS: Tool<unknown>[] = [
  publicGamesOfDayTool,
  standingsTool,
  teamsTool,
  teamStatsTool,
];

function toDefinition(tool: Tool<AssistantToolContext>): AssistantToolDefinition {
  // Le schéma de core décrit ce que l'IA doit envoyer : on le traduit tel quel en JSON Schema.
  // La clé $schema est retirée : elle ne décrit pas les paramètres.
  const inputSchema = Object.fromEntries(
    Object.entries(z.toJSONSchema(tool.schema, { io: "input" })).filter(
      ([key]) => key !== "$schema",
    ),
  );
  return { name: tool.name, description: tool.description, inputSchema };
}

export const ASSISTANT_TOOL_DEFINITIONS: AssistantToolDefinition[] = TOOLS.map(toDefinition);

async function executeTool<Ctx>(
  tools: Tool<Ctx>[],
  db: PrismaClient,
  ctx: Ctx,
  call: { name: string; input: unknown; failureLog: string },
): Promise<ToolExecution> {
  const tool = tools.find((candidate) => candidate.name === call.name);
  if (tool === undefined) {
    return { content: JSON.stringify({ error: "Outil inconnu." }), isError: true };
  }
  try {
    const output = await tool.run(db, ctx, call.input);
    return output.ok
      ? { content: JSON.stringify(output.data), isError: false }
      : { content: JSON.stringify({ error: output.error }), isError: true };
  } catch (error) {
    console.error(call.failureLog, { tool: call.name, ...describeError(error) });
    return { content: JSON.stringify({ error: "Erreur interne." }), isError: true };
  }
}

export function createAssistantToolbox(
  db: PrismaClient,
  ctx: AssistantToolContext,
): AssistantToolbox {
  return {
    definitions: ASSISTANT_TOOL_DEFINITIONS,
    execute(name, input) {
      return executeTool(TOOLS, db, ctx, {
        name,
        input,
        failureLog: "Échec d'un outil de l'assistant",
      });
    },
  };
}

export function createPublicToolbox(db: PrismaClient): PublicToolbox {
  return {
    tools: PUBLIC_TOOLS.map(({ name, description, schema }) => ({ name, description, schema })),
    execute(name, input) {
      return executeTool(PUBLIC_TOOLS, db, undefined, {
        name,
        input,
        failureLog: "Échec d'un outil public",
      });
    },
  };
}
