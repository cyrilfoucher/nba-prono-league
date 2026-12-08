import { readFileSync } from "node:fs";

import { fetchGamesByDates, type Game, type GameAdvice } from "@repo/core";
import { getFinalGamesOfSeason, getGamesNeedingAdvice, saveGameAdvice } from "@repo/db";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { AdviceProvider } from "../../advice/advice-provider";
import { createAnthropicProvider } from "../../advice/anthropic-provider";
import { GET } from "./route";

// La fabrique remplace tout le module : le vrai client Prisma n'est jamais chargé.
vi.mock("@repo/db", () => ({
  prisma: { fake: "prisma" },
  getGamesNeedingAdvice: vi.fn(),
  getFinalGamesOfSeason: vi.fn(),
  saveGameAdvice: vi.fn(),
}));
// Aucun appel réel à l'API d'Anthropic : le fournisseur est remplacé par un faux.
vi.mock("../../advice/anthropic-provider", () => ({ createAnthropicProvider: vi.fn() }));

const ADVICE_SECRET = "test-advice-secret";

const VALID: GameAdvice = {
  winner: "home",
  confidence: "medium",
  explanation: "L'équipe à domicile a le meilleur bilan sur ses 10 derniers matchs.",
};

let seasonGames: Game[];
let upcomingGames: Game[];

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
    seasonGames = await fetchGamesByDates(["2026-11-22"], "test-api-key");
  } finally {
    vi.unstubAllGlobals();
  }
  // Matchs réels de la fixture du 22/11 ; seuls le statut et les scores sont modifiés pour en
  // faire des matchs à venir.
  upcomingGames = seasonGames.slice(0, 3).map((game) => ({
    ...game,
    status: "scheduled",
    homeScore: null,
    visitorScore: null,
  }));
});

function adviceRequest(authorization: string | null = `Bearer ${ADVICE_SECRET}`) {
  const headers = new Headers();
  if (authorization !== null) {
    headers.set("authorization", authorization);
  }
  return new Request("http://localhost/api/advice", { headers });
}

function useProvider(requestAdvice: AdviceProvider["requestAdvice"]) {
  const spy = vi.fn(requestAdvice);
  vi.mocked(createAnthropicProvider).mockReturnValue({ model: "fake-model", requestAdvice: spy });
  return spy;
}

describe("GET /api/advice", () => {
  beforeEach(() => {
    vi.stubEnv("ADVICE_SECRET", ADVICE_SECRET);
    vi.stubEnv("ANTHROPIC_API_KEY", "test-anthropic-key");
    vi.stubEnv("DATABASE_URL", "postgresql://test");
    vi.mocked(getGamesNeedingAdvice).mockResolvedValue(upcomingGames);
    vi.mocked(getFinalGamesOfSeason).mockResolvedValue(seasonGames);
    vi.mocked(saveGameAdvice).mockResolvedValue(true);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetAllMocks();
    vi.restoreAllMocks();
  });

  describe("configuration et authentification", () => {
    it("renvoie 500 avec le nom de la variable si ADVICE_SECRET est absent", async () => {
      vi.stubEnv("ADVICE_SECRET", undefined);

      const response = await GET(adviceRequest());

      expect(response.status).toBe(500);
      await expect(response.json()).resolves.toEqual({
        error: "Variable d'environnement manquante : ADVICE_SECRET",
      });
      expect(getGamesNeedingAdvice).not.toHaveBeenCalled();
    });

    it("renvoie 401 sans en-tête Authorization", async () => {
      const response = await GET(adviceRequest(null));

      expect(response.status).toBe(401);
      await expect(response.json()).resolves.toEqual({ error: "Non autorisé" });
      expect(getGamesNeedingAdvice).not.toHaveBeenCalled();
    });

    it("renvoie 401 avec un mauvais secret", async () => {
      const response = await GET(adviceRequest("Bearer mauvais-secret"));

      expect(response.status).toBe(401);
      expect(createAnthropicProvider).not.toHaveBeenCalled();
    });

    it("ne révèle pas une clé Anthropic manquante à un appelant non authentifié", async () => {
      vi.stubEnv("ANTHROPIC_API_KEY", undefined);

      const response = await GET(adviceRequest(null));

      expect(response.status).toBe(401);
    });

    it("renvoie 500 avec le nom si ANTHROPIC_API_KEY manque", async () => {
      vi.stubEnv("ANTHROPIC_API_KEY", undefined);

      const response = await GET(adviceRequest());

      expect(response.status).toBe(500);
      await expect(response.json()).resolves.toEqual({
        error: "Variable d'environnement manquante : ANTHROPIC_API_KEY",
      });
    });

    it("renvoie 500 avec le nom si DATABASE_URL manque", async () => {
      vi.stubEnv("DATABASE_URL", undefined);

      const response = await GET(adviceRequest());

      expect(response.status).toBe(500);
      await expect(response.json()).resolves.toEqual({
        error: "Variable d'environnement manquante : DATABASE_URL",
      });
    });
  });

  describe("génération des conseils", () => {
    it("ne contacte pas l'IA quand aucun match n'attend de conseil", async () => {
      vi.mocked(getGamesNeedingAdvice).mockResolvedValue([]);

      const response = await GET(adviceRequest());

      expect(response.status).toBe(200);
      await expect(response.json()).resolves.toEqual({ generated: 0, failed: 0 });
      expect(createAnthropicProvider).not.toHaveBeenCalled();
      expect(getFinalGamesOfSeason).not.toHaveBeenCalled();
    });

    it("génère et enregistre un conseil par match", async () => {
      const requestAdvice = useProvider(() => Promise.resolve(JSON.stringify(VALID)));

      const response = await GET(adviceRequest());

      await expect(response.json()).resolves.toEqual({ generated: 3, failed: 0 });
      expect(createAnthropicProvider).toHaveBeenCalledWith("test-anthropic-key");
      expect(requestAdvice).toHaveBeenCalledTimes(3);
      for (const game of upcomingGames) {
        expect(saveGameAdvice).toHaveBeenCalledWith(
          { fake: "prisma" },
          game.id,
          VALID,
          "fake-model",
        );
      }
    });

    it("envoie à l'IA les statistiques construites par buildAdvicePrompt", async () => {
      const requestAdvice = useProvider(() => Promise.resolve(JSON.stringify(VALID)));
      const first = upcomingGames[0];
      if (first === undefined) {
        throw new Error("Fixture vide");
      }

      await GET(adviceRequest());

      expect(requestAdvice).toHaveBeenCalledWith(
        expect.stringContaining(
          `${first.homeTeam.name} (domicile) contre ${first.visitorTeam.name} (extérieur).`,
        ),
      );
    });

    it("lance les matchs en parallèle, sans attendre la fin du précédent", async () => {
      let pending = 0;
      let maxPending = 0;
      useProvider(async () => {
        pending++;
        maxPending = Math.max(maxPending, pending);
        await new Promise((resolve) => setTimeout(resolve, 5));
        pending--;
        return JSON.stringify(VALID);
      });

      await GET(adviceRequest());

      expect(maxPending).toBe(3);
    });

    it("compte un match en échec sans bloquer les autres", async () => {
      const failingGame = upcomingGames[1];
      useProvider((prompt) =>
        failingGame !== undefined && prompt.startsWith(failingGame.homeTeam.name)
          ? Promise.reject(Object.assign(new Error("Overloaded"), { status: 529 }))
          : Promise.resolve(JSON.stringify(VALID)),
      );

      const response = await GET(adviceRequest());

      await expect(response.json()).resolves.toEqual({ generated: 2, failed: 1 });
      expect(saveGameAdvice).toHaveBeenCalledTimes(2);
      expect(console.error).toHaveBeenCalledWith("Échec du conseil d'un match", {
        gameId: failingGame?.id,
        name: "Error",
        status: 529,
      });
    });

    it("compte comme échec un conseil abandonné après deux réponses refusées", async () => {
      const abandonedGame = upcomingGames[0];
      const requestAdvice = useProvider((prompt) =>
        abandonedGame !== undefined && prompt.startsWith(abandonedGame.homeTeam.name)
          ? Promise.resolve(JSON.stringify({ ...VALID, explanation: "Trop court" }))
          : Promise.resolve(JSON.stringify(VALID)),
      );

      const response = await GET(adviceRequest());

      await expect(response.json()).resolves.toEqual({ generated: 2, failed: 1 });
      // Deux essais pour le match abandonné, un pour chacun des deux autres.
      expect(requestAdvice).toHaveBeenCalledTimes(4);
      expect(saveGameAdvice).toHaveBeenCalledTimes(2);
    });

    it("compte comme échec une erreur d'enregistrement sans bloquer les autres", async () => {
      useProvider(() => Promise.resolve(JSON.stringify(VALID)));
      vi.mocked(saveGameAdvice)
        .mockResolvedValueOnce(true)
        .mockRejectedValueOnce(new Error("Base injoignable"))
        .mockResolvedValueOnce(true);

      const response = await GET(adviceRequest());

      await expect(response.json()).resolves.toEqual({ generated: 2, failed: 1 });
    });

    it("ne compte pas un conseil déjà enregistré par un appel simultané", async () => {
      useProvider(() => Promise.resolve(JSON.stringify(VALID)));
      vi.mocked(saveGameAdvice).mockResolvedValueOnce(false);

      const response = await GET(adviceRequest());

      await expect(response.json()).resolves.toEqual({ generated: 2, failed: 0 });
    });

    it("renvoie 500 si la lecture des matchs en base échoue", async () => {
      vi.mocked(getGamesNeedingAdvice).mockRejectedValue(new Error("Base injoignable"));

      const response = await GET(adviceRequest());

      expect(response.status).toBe(500);
      await expect(response.json()).resolves.toEqual({ error: "Échec de la lecture en base" });
      expect(createAnthropicProvider).not.toHaveBeenCalled();
    });
  });
});
