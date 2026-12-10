import { readFileSync } from "node:fs";

import { fetchGamesByDates, type Game } from "@repo/core";
import type {
  consumeRateLimit,
  getFinalGamesOfSeason,
  getGamesOfDay,
  getPredictionsOfUser,
  getTeam,
  getTeams,
} from "@repo/db";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { MCP_MAX_BODY_BYTES } from "./limits";
import { DELETE, GET, POST } from "./route";

const mocks = vi.hoisted(() => ({
  consumeRateLimit: vi.fn<typeof consumeRateLimit>(),
  getGamesOfDay: vi.fn<typeof getGamesOfDay>(),
  getPredictionsOfUser: vi.fn<typeof getPredictionsOfUser>(),
  getFinalGamesOfSeason: vi.fn<typeof getFinalGamesOfSeason>(),
  getTeam: vi.fn<typeof getTeam>(),
  getTeams: vi.fn<typeof getTeams>(),
}));

// La fabrique remplace tout le module : le vrai client Prisma n'est jamais chargé.
vi.mock("@repo/db", () => ({ ...mocks, prisma: {} }));

const IP = "203.0.113.7";
const MCP_HEADERS = {
  "content-type": "application/json",
  accept: "application/json, text/event-stream",
};

let games: Game[];

beforeAll(async () => {
  const raw = readFileSync(
    new URL(
      "../../../../../packages/core/src/balldontlie/fixtures/games-2026-11-22.json",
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
  mocks.consumeRateLimit.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });
});

afterEach(() => {
  vi.unstubAllEnvs();
});

function firstGame(): Game {
  const game = games[0];
  if (game === undefined) {
    throw new Error("Fixture vide");
  }
  return game;
}

function request(
  body: unknown,
  headers: Record<string, string> = { "x-forwarded-for": IP },
): Request {
  return new Request("http://localhost/api/mcp", {
    method: "POST",
    headers: { ...MCP_HEADERS, ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

function rpc(method: string, params: Record<string, unknown> = {}) {
  return { jsonrpc: "2.0", id: 1, method, params };
}

function callTool(name: string, args: Record<string, unknown>) {
  return rpc("tools/call", { name, arguments: args });
}

// Réponse JSON-RPC à tools/call : un seul bloc de texte, le JSON produit par l'outil.
const toolResponseSchema = z.object({
  result: z.object({
    content: z.tuple([z.object({ type: z.literal("text"), text: z.string() })]),
    isError: z.boolean().optional(),
  }),
});

async function callToolResult(name: string, args: Record<string, unknown>) {
  const response = await POST(request(callTool(name, args)));
  expect(response.status).toBe(200);
  const { result } = toolResponseSchema.parse(await response.json());
  return { isError: result.isError ?? false, text: result.content[0].text };
}

describe("méthodes", () => {
  it.each([
    ["GET", GET],
    ["DELETE", DELETE],
  ])("répond 405 à %s, sans compter de requête", (_method, handler) => {
    const response = handler();

    expect(response.status).toBe(405);
    expect(response.headers.get("allow")).toBe("POST");
    expect(mocks.consumeRateLimit).not.toHaveBeenCalled();
  });
});

describe("limite par IP", () => {
  it("compte la requête sur la clé de l'IP, 30 par minute", async () => {
    await POST(request(rpc("tools/list")));

    expect(mocks.consumeRateLimit).toHaveBeenCalledWith(
      expect.anything(),
      `rl:ip:${IP}:mcp`,
      60_000,
      30,
    );
  });

  it("préfère l'IP fournie par Vercel", async () => {
    await POST(
      request(rpc("tools/list"), {
        "x-vercel-forwarded-for": "198.51.100.4",
        "x-forwarded-for": IP,
      }),
    );

    expect(mocks.consumeRateLimit.mock.calls[0]?.[1]).toBe("rl:ip:198.51.100.4:mcp");
  });

  it("répond 429 avec Retry-After au-delà de la limite, sans exécuter d'outil", async () => {
    mocks.consumeRateLimit.mockResolvedValue({ allowed: false, retryAfterSeconds: 42 });

    const response = await POST(request(callTool("teams", {})));

    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("42");
    expect(mocks.getTeams).not.toHaveBeenCalled();
  });

  it("refuse une requête sans IP en production (400), sans compteur commun", async () => {
    vi.stubEnv("NODE_ENV", "production");

    const response = await POST(request(rpc("tools/list"), {}));

    expect(response.status).toBe(400);
    expect(mocks.consumeRateLimit).not.toHaveBeenCalled();
  });

  it("utilise la clé locale sans IP en développement", async () => {
    vi.stubEnv("NODE_ENV", "development");

    const response = await POST(request(rpc("tools/list"), {}));

    expect(response.status).toBe(200);
    expect(mocks.consumeRateLimit.mock.calls[0]?.[1]).toBe("rl:ip:local:mcp");
  });

  it("répond 500 sans laisser passer la requête si la base est indisponible", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.consumeRateLimit.mockRejectedValue(new Error("connexion refusée"));

    const response = await POST(request(callTool("teams", {})));

    expect(response.status).toBe(500);
    expect(mocks.getTeams).not.toHaveBeenCalled();
  });
});

describe("corps de la requête", () => {
  it("répond 413 au-delà de la limite de taille", async () => {
    const response = await POST(request("a".repeat(MCP_MAX_BODY_BYTES + 1)));

    expect(response.status).toBe(413);
  });

  it("répond 400 à un JSON invalide", async () => {
    const response = await POST(request("{pas du json"));

    expect(response.status).toBe(400);
  });

  it("refuse une liste de messages (400, -32600), sans exécuter d'outil", async () => {
    const response = await POST(
      request([callTool("teams", {}), callTool("games_of_day", { date: "2026-11-22" })]),
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ jsonrpc: "2.0", error: { code: -32600 } });
    expect(mocks.getTeams).not.toHaveBeenCalled();
    expect(mocks.getGamesOfDay).not.toHaveBeenCalled();
  });
});

describe("protocole MCP", () => {
  it("répond à initialize en JSON, sans session", async () => {
    const response = await POST(
      request(
        rpc("initialize", {
          protocolVersion: "2025-06-18",
          capabilities: {},
          clientInfo: { name: "test", version: "1.0.0" },
        }),
      ),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(response.headers.get("mcp-session-id")).toBeNull();
    expect(await response.json()).toMatchObject({
      result: { serverInfo: { name: "nba-prono" }, capabilities: { tools: {} } },
    });
  });

  it("liste uniquement les 4 outils publics, avec le schéma JSON tiré de core", async () => {
    const response = await POST(request(rpc("tools/list")));

    const body: unknown = await response.json();
    expect(body).toMatchObject({
      result: {
        tools: [
          { name: "games_of_day", inputSchema: { type: "object", required: ["date"] } },
          { name: "standings", inputSchema: { type: "object" } },
          { name: "teams", inputSchema: { type: "object" } },
          { name: "team_stats", inputSchema: { type: "object", required: ["teamId"] } },
        ],
      },
    });
    expect(JSON.stringify(body)).not.toContain("my_leagues");
    expect(JSON.stringify(body)).not.toContain("league_ranking");
  });

  it("renvoie les matchs du jour sans aucun prono", async () => {
    const game = firstGame();
    mocks.getGamesOfDay.mockResolvedValue([{ ...game, advice: null }]);

    const result = await callToolResult("games_of_day", { date: "2026-11-22" });

    expect(result.isError).toBe(false);
    expect(JSON.parse(result.text)).toMatchObject({
      date: "2026-11-22",
      games: [{ gameId: game.id, homeScore: game.homeScore, visitorScore: game.visitorScore }],
    });
    expect(result.text).not.toContain("myPick");
    expect(mocks.getPredictionsOfUser).not.toHaveBeenCalled();
  });

  it("renvoie un résultat en erreur pour un paramètre invalide, sans lire la base", async () => {
    const result = await callToolResult("games_of_day", { date: "demain" });

    expect(result.isError).toBe(true);
    expect(mocks.getGamesOfDay).not.toHaveBeenCalled();
  });

  it("renvoie un résultat en erreur générique si la base échoue, sans lever d'exception", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.getTeams.mockRejectedValue(new Error("connexion perdue à postgres://secret"));

    const result = await callToolResult("teams", {});

    expect(result).toEqual({ isError: true, text: JSON.stringify({ error: "Erreur interne." }) });
  });

  it("refuse un outil privé de l'assistant", async () => {
    const result = await callToolResult("my_leagues", {});

    expect(result.isError).toBe(true);
  });
});
