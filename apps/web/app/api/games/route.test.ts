import { readFileSync } from "node:fs";

import { fetchGamesByDates, type Game, type GameAdvice } from "@repo/core";
import type { GameOfDay, getGamesOfDay, getPredictionsOfUser, UserPrediction } from "@repo/db";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { getCurrentUser } from "../../accounts/session";
import { GET } from "./route";

const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn<typeof getCurrentUser>(),
  getGamesOfDay: vi.fn<typeof getGamesOfDay>(),
  getPredictionsOfUser: vi.fn<typeof getPredictionsOfUser>(),
  prisma: {},
}));

// La fabrique remplace tout le module : le vrai client Prisma n'est jamais chargé.
vi.mock("@repo/db", () => ({
  prisma: mocks.prisma,
  getGamesOfDay: mocks.getGamesOfDay,
  getPredictionsOfUser: mocks.getPredictionsOfUser,
}));
// Évite de charger Better Auth : la lecture par cookie ou par jeton est testée dans
// accounts/session.test.ts ; ici, la session est choisie par chaque test.
vi.mock("../../accounts/session", () => ({ getCurrentUser: mocks.getCurrentUser }));

const PLAYER = { id: "user-1", displayName: "Joueur_1", isDemo: false };
// Lundi 23/11/2026, 12:00 à Paris : lendemain de la soirée de la fixture.
const NOW = new Date("2026-11-23T11:00:00.000Z");
const TODAY = "2026-11-23";
const YESTERDAY = "2026-11-22";
const TOMORROW = "2026-11-24";

// Texte du conseil : donnée de test, pas une réponse réelle de l'IA.
const ADVICE: GameAdvice = {
  winner: "home",
  confidence: "medium",
  explanation: "L'équipe à domicile a le meilleur bilan sur ses 10 derniers matchs.",
};

let yesterdayGames: GameOfDay[];
let todayGames: GameOfDay[];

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
  let games: Game[];
  try {
    games = await fetchGamesByDates(["2026-11-22"], "test-api-key");
  } finally {
    vi.unstubAllGlobals();
  }
  // Matchs réels, sans modification : à Paris, le premier tombe le 22/11 au soir,
  // les six autres après minuit, donc le 23/11.
  yesterdayGames = games.slice(0, 1).map((game) => ({ ...game, advice: null }));
  todayGames = games.slice(1).map((game) => ({ ...game, advice: null }));
});

function request(query = ""): Request {
  return new Request(`http://localhost/api/games${query}`);
}

function prediction(gameId: number, pick: UserPrediction["pick"]): UserPrediction {
  return { gameId, pick, createdAt: new Date("2026-11-22T18:00:00.000Z"), updatedAt: null };
}

// Les dates des matchs deviennent des chaînes une fois passées en JSON.
function asJson(value: unknown): unknown {
  return JSON.parse(JSON.stringify(value));
}

function gameAt(games: GameOfDay[], index: number): GameOfDay {
  const game = games[index];
  if (game === undefined) {
    throw new Error(`La fixture doit contenir au moins ${String(index + 1)} matchs.`);
  }
  return game;
}

beforeEach(() => {
  // Seule la date est simulée : les promesses et les minuteries restent réelles.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  mocks.getCurrentUser.mockReset().mockResolvedValue(PLAYER);
  mocks.getGamesOfDay.mockReset().mockResolvedValue(todayGames);
  mocks.getPredictionsOfUser.mockReset().mockResolvedValue([]);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("GET /api/games", () => {
  describe("session", () => {
    it("répond 401 sans session (jeton absent, invalide ou expiré, ou cookie absent), sans lire la base", async () => {
      mocks.getCurrentUser.mockResolvedValue(null);

      const response = await GET(request());

      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({ error: "Connexion requise." });
      expect(mocks.getGamesOfDay).not.toHaveBeenCalled();
      expect(mocks.getPredictionsOfUser).not.toHaveBeenCalled();
    });

    it("répond 401 même avec un jour invalide : la session est vérifiée d'abord", async () => {
      mocks.getCurrentUser.mockResolvedValue(null);

      const response = await GET(request("?jour=abc"));

      expect(response.status).toBe(401);
    });
  });

  describe("jour demandé", () => {
    it.each([
      ["une date inexistante", "?jour=2026-02-30"],
      ["un texte qui n'est pas une date", "?jour=abc"],
      ["un jour vide", "?jour="],
      ["un format sans zéros", "?jour=2026-11-3"],
      ["la veille du début de saison", "?jour=2026-10-19"],
      ["le 8e jour après aujourd'hui", "?jour=2026-12-01"],
      ["une date très lointaine", "?jour=9999-12-31"],
    ])("répond 400 pour %s, sans lire la base", async (_description, query) => {
      const response = await GET(request(query));

      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: "Jour invalide." });
      expect(mocks.getGamesOfDay).not.toHaveBeenCalled();
      expect(mocks.getPredictionsOfUser).not.toHaveBeenCalled();
    });

    it("utilise le jour courant de Paris quand aucun jour n'est demandé", async () => {
      const response = await GET(request());

      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ day: TODAY });
      expect(mocks.getGamesOfDay).toHaveBeenCalledExactlyOnceWith(mocks.prisma, TODAY);
    });

    it("prend le jour de Paris, pas celui d'UTC, juste après minuit à Paris", async () => {
      // 23:30 UTC le 22/11 = 00:30 à Paris le 23/11.
      vi.setSystemTime(new Date("2026-11-22T23:30:00.000Z"));

      const response = await GET(request());

      expect(await response.json()).toMatchObject({ day: TODAY });
      expect(mocks.getGamesOfDay).toHaveBeenCalledWith(mocks.prisma, TODAY);
    });

    it.each([
      ["hier", YESTERDAY],
      ["demain", TOMORROW],
      ["le premier jour de la saison", "2026-10-20"],
      ["le dernier jour disponible (aujourd'hui + 7)", "2026-11-30"],
    ])("lit les matchs du jour demandé : %s", async (_description, day) => {
      mocks.getGamesOfDay.mockResolvedValue(day === YESTERDAY ? yesterdayGames : []);

      const response = await GET(request(`?jour=${day}`));

      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ day });
      expect(mocks.getGamesOfDay).toHaveBeenCalledExactlyOnceWith(mocks.prisma, day);
    });
  });

  describe("matchs et pronos", () => {
    it("renvoie une liste vide pour un jour sans match", async () => {
      mocks.getGamesOfDay.mockResolvedValue([]);

      const response = await GET(request(`?jour=${TOMORROW}`));

      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ day: TOMORROW, games: [] });
      expect(mocks.getPredictionsOfUser).toHaveBeenCalledExactlyOnceWith(
        mocks.prisma,
        PLAYER.id,
        [],
      );
    });

    it("lit les pronos du joueur connecté pour les matchs du jour", async () => {
      await GET(request());

      expect(mocks.getPredictionsOfUser).toHaveBeenCalledExactlyOnceWith(
        mocks.prisma,
        PLAYER.id,
        todayGames.map((game) => game.id),
      );
    });

    it("met pick à null pour chaque match sans prono", async () => {
      const response = await GET(request());

      expect(await response.json()).toEqual({
        day: TODAY,
        games: asJson(todayGames.map((game) => ({ ...game, pick: null, isOpen: false }))),
      });
    });

    it("rattache chaque prono à son match, et null pour les autres", async () => {
      const first = gameAt(todayGames, 0);
      const third = gameAt(todayGames, 2);
      mocks.getPredictionsOfUser.mockResolvedValue([
        prediction(third.id, "visitor"),
        prediction(first.id, "home"),
      ]);

      const response = await GET(request());

      expect(await response.json()).toEqual({
        day: TODAY,
        games: asJson(
          todayGames.map((game) => ({
            ...game,
            pick: game.id === first.id ? "home" : game.id === third.id ? "visitor" : null,
            isOpen: false,
          })),
        ),
      });
    });

    it("donne un prono à chaque match quand le joueur a tout pronostiqué", async () => {
      mocks.getPredictionsOfUser.mockResolvedValue(
        todayGames.map((game) => prediction(game.id, "visitor")),
      );

      const response = await GET(request());
      const body: unknown = await response.json();

      expect(body).toEqual({
        day: TODAY,
        games: asJson(todayGames.map((game) => ({ ...game, pick: "visitor", isOpen: false }))),
      });
    });

    it("transmet l'avis de l'IA tel quel, et null pour un match sans avis", async () => {
      // Seul l'avis est ajouté au premier match de la fixture.
      const withAdvice: GameOfDay = { ...gameAt(todayGames, 0), advice: ADVICE };
      const withoutAdvice = gameAt(todayGames, 1);
      mocks.getGamesOfDay.mockResolvedValue([withAdvice, withoutAdvice]);

      const response = await GET(request());

      expect(await response.json()).toEqual({
        day: TODAY,
        games: asJson([
          { ...withAdvice, pick: null, isOpen: false },
          { ...withoutAdvice, pick: null, isOpen: false },
        ]),
      });
    });

    it("interdit la mise en cache de la réponse", async () => {
      const response = await GET(request());

      expect(response.status).toBe(200);
      expect(response.headers.get("Cache-Control")).toBe("no-store");
    });
  });

  describe("ouverture des pronos (isOpen)", () => {
    // Tous les matchs de la fixture sont terminés : pour les cas « à venir » et « en cours »,
    // seuls le statut et les scores (remis à null) sont modifiés, jamais l'horaire.
    function withStatus(game: GameOfDay, status: GameOfDay["status"]): GameOfDay {
      return status === "final" ? game : { ...game, status, homeScore: null, visitorScore: null };
    }

    async function expectIsOpen(game: GameOfDay, isOpen: boolean): Promise<void> {
      mocks.getGamesOfDay.mockResolvedValue([game]);

      const response = await GET(request(`?jour=${TODAY}`));

      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({
        day: TODAY,
        games: asJson([{ ...game, pick: null, isOpen }]),
      });
    }

    // MIA-OKC, coup d'envoi réel le 22/11 à 23:00 UTC (00:00 à Paris le 23/11).
    const kickoff = (): GameOfDay => gameAt(todayGames, 0);

    it("vaut true pour un match à venir (scheduled, coup d'envoi pas encore passé)", async () => {
      const game = withStatus(kickoff(), "scheduled");
      vi.setSystemTime(new Date(game.startsAt.getTime() - 60 * 60 * 1000));

      await expectIsOpen(game, true);
    });

    it("vaut false pour un match encore scheduled mais dont le coup d'envoi est passé", async () => {
      // Horloge par défaut : 23/11 12:00 à Paris, bien après le coup d'envoi.
      await expectIsOpen(withStatus(kickoff(), "scheduled"), false);
    });

    it.each([
      ["en cours", "in_progress"],
      ["reporté", "postponed"],
      ["annulé", "canceled"],
    ] as const)(
      "vaut false pour un match %s, même avant l'horaire prévu",
      async (_description, status) => {
        const game = withStatus(kickoff(), status);
        vi.setSystemTime(new Date(game.startsAt.getTime() - 60 * 60 * 1000));

        await expectIsOpen(game, false);
      },
    );

    it("vaut false pour un match terminé (fixture non modifiée)", async () => {
      await expectIsOpen(kickoff(), false);
    });

    it.each([
      ["1 ms avant le coup d'envoi", -1, true],
      ["pile au coup d'envoi", 0, false],
      ["1 ms après le coup d'envoi", 1, false],
    ])("suit l'horloge du serveur : %s", async (_description, offsetMs, expected) => {
      const game = withStatus(kickoff(), "scheduled");
      vi.setSystemTime(new Date(game.startsAt.getTime() + offsetMs));

      await expectIsOpen(game, expected);
    });

    it("calcule isOpen match par match dans une même réponse", async () => {
      // Le premier match passe en scheduled ; le second reste tel quel (final).
      const open = withStatus(gameAt(todayGames, 0), "scheduled");
      const closed = gameAt(todayGames, 1);
      mocks.getGamesOfDay.mockResolvedValue([open, closed]);
      vi.setSystemTime(new Date(open.startsAt.getTime() - 1));

      const response = await GET(request(`?jour=${TODAY}`));

      expect(await response.json()).toEqual({
        day: TODAY,
        games: asJson([
          { ...open, pick: null, isOpen: true },
          { ...closed, pick: null, isOpen: false },
        ]),
      });
    });
  });

  describe("erreurs de base", () => {
    const MESSAGE = "Les matchs n'ont pas pu être chargés. Nouvel essai possible dans un instant.";

    it("répond 500 et journalise le nom de l'erreur si la lecture des matchs échoue", async () => {
      const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
      mocks.getGamesOfDay.mockRejectedValue(new TypeError("connexion refusée à db.example"));

      const response = await GET(request());

      expect(response.status).toBe(500);
      expect(await response.json()).toEqual({ error: MESSAGE });
      expect(mocks.getPredictionsOfUser).not.toHaveBeenCalled();
      expect(consoleError).toHaveBeenCalledExactlyOnceWith(
        "Échec de la lecture des matchs du jour",
        { name: "TypeError" },
      );
    });

    it("répond 500 et journalise le nom de l'erreur si la lecture des pronos échoue", async () => {
      const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
      mocks.getPredictionsOfUser.mockRejectedValue(new Error("délai dépassé"));

      const response = await GET(request());

      expect(response.status).toBe(500);
      expect(await response.json()).toEqual({ error: MESSAGE });
      expect(consoleError).toHaveBeenCalledExactlyOnceWith(
        "Échec de la lecture des matchs du jour",
        { name: "Error" },
      );
    });

    it("journalise UnknownError quand la base rejette autre chose qu'une Error", async () => {
      const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
      mocks.getGamesOfDay.mockRejectedValue("panne");

      const response = await GET(request());

      expect(response.status).toBe(500);
      expect(consoleError).toHaveBeenCalledWith("Échec de la lecture des matchs du jour", {
        name: "UnknownError",
      });
    });
  });
});
