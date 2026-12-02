import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { gamesResponseSchema } from "../balldontlie/schemas";
import { toGame } from "../balldontlie/to-game";
import type { Game } from "../games/types";
import type { GameSide } from "../games/winner";
import { getPredictionStats, type StatsPrediction } from "./stats";

// Les 7 matchs réels du 22/11/2026, tous terminés.
const fixture = gamesResponseSchema.parse(
  JSON.parse(
    readFileSync(new URL("../balldontlie/fixtures/games-2026-11-22.json", import.meta.url), "utf8"),
  ),
);
const fixtureGames: Game[] = fixture.data.map(toGame);

function gameById(id: number): Game {
  const game = fixtureGames.find((g) => g.id === id);
  if (!game) {
    throw new Error(`Match ${String(id)} absent de la fixture`);
  }
  return game;
}

// ATL 107 - 97 DET : victoire à domicile.
const atlDet = gameById(21718162);
// MIA 123 - 113 OKC : victoire à domicile.
const miaOkc = gameById(21718163);
// CHI 145 - 151 DEN : victoire à l'extérieur.
const chiDen = gameById(21718166);
// GSW 88 - 87 BOS : victoire à domicile.
const gswBos = gameById(21718170);

// Match réel WAS-ORL, statut passé à "scheduled" et scores retirés (match pas encore joué).
const scheduledGame: Game = {
  ...gameById(21718165),
  status: "scheduled",
  homeScore: null,
  visitorScore: null,
};
// Match réel NYK-IND, statut passé à "in_progress" (scores finaux gardés comme score en cours).
const inProgressGame: Game = { ...gameById(21718169), status: "in_progress" };

// Match réel UTA 114 - 116 DAL, statut passé à "postponed". Les vrais scores sont gardés
// exprès (toGame les mettrait à null) : on vérifie que le statut seul suffit à l'exclure.
const postponedGame: Game = { ...gameById(21718167), status: "postponed" };
// Match réel WAS 116 - 96 ORL, statut passé à "canceled". Vrais scores gardés pour la même raison.
const canceledGame: Game = { ...gameById(21718165), status: "canceled" };
// Match réel NYK 113 - 106 IND, score de IND passé à 113 : égalité impossible en NBA (donnée erronée).
const tiedFinalGame: Game = { ...gameById(21718169), visitorScore: 113 };
// Match réel MIA 123 - 113 OKC, score de MIA passé à null alors que le statut reste "final".
const missingScoreFinalGame: Game = { ...gameById(21718163), homeScore: null };

function pick(game: Game, side: GameSide): StatsPrediction {
  return { game, pick: side };
}

describe("getPredictionStats", () => {
  it("renvoie 0 match terminé et un taux null pour une liste vide", () => {
    expect(getPredictionStats([])).toEqual({ finished: 0, correct: 0, successRate: null });
  });

  it("renvoie un taux null quand aucun prono ne porte sur un match terminé", () => {
    const stats = getPredictionStats([pick(scheduledGame, "home"), pick(inProgressGame, "home")]);

    expect(stats).toEqual({ finished: 0, correct: 0, successRate: null });
  });

  it("compte les bons et les mauvais pronos et calcule le taux de réussite", () => {
    const stats = getPredictionStats([
      pick(atlDet, "home"), // bon
      pick(miaOkc, "visitor"), // mauvais
      pick(chiDen, "visitor"), // bon
      pick(gswBos, "visitor"), // mauvais
    ]);

    expect(stats).toEqual({ finished: 4, correct: 2, successRate: 0.5 });
  });

  it("renvoie un taux de 1 quand tous les pronos sont bons", () => {
    const stats = getPredictionStats([pick(atlDet, "home"), pick(chiDen, "visitor")]);

    expect(stats).toEqual({ finished: 2, correct: 2, successRate: 1 });
  });

  it("renvoie un taux de 0 (et non null) quand tous les pronos sont faux", () => {
    const stats = getPredictionStats([pick(atlDet, "visitor"), pick(chiDen, "home")]);

    expect(stats).toEqual({ finished: 2, correct: 0, successRate: 0 });
  });

  it("ne compte pas les matchs pas terminés à côté des matchs terminés", () => {
    const stats = getPredictionStats([
      pick(chiDen, "visitor"), // bon
      pick(gswBos, "visitor"), // mauvais
      pick(atlDet, "home"), // bon
      pick(scheduledGame, "home"),
      pick(inProgressGame, "home"),
    ]);

    expect(stats.finished).toBe(3);
    expect(stats.correct).toBe(2);
    expect(stats.successRate).toBeCloseTo(2 / 3);
  });

  describe("ne compte pas les pronos sur un match sans vainqueur valable", () => {
    // Sauf pour l'égalité, chaque prono exclu serait "bon" si le match était compté par
    // erreur (ou si un score null était lu comme 0) : le test vérifie donc aussi `correct`.
    it("ignore un match reporté (postponed)", () => {
      const stats = getPredictionStats([
        pick(atlDet, "home"), // bon
        pick(gswBos, "visitor"), // mauvais
        pick(postponedGame, "visitor"),
      ]);

      expect(stats).toEqual({ finished: 2, correct: 1, successRate: 0.5 });
    });

    it("ignore un match annulé (canceled)", () => {
      const stats = getPredictionStats([
        pick(atlDet, "home"), // bon
        pick(gswBos, "visitor"), // mauvais
        pick(canceledGame, "home"),
      ]);

      expect(stats).toEqual({ finished: 2, correct: 1, successRate: 0.5 });
    });

    it("ignore un match terminé avec des scores égaux", () => {
      const stats = getPredictionStats([
        pick(atlDet, "home"), // bon
        pick(gswBos, "visitor"), // mauvais
        pick(tiedFinalGame, "home"),
        pick(chiDen, "visitor"), // bon
      ]);

      expect(stats.finished).toBe(3);
      expect(stats.correct).toBe(2);
      expect(stats.successRate).toBeCloseTo(2 / 3);
    });

    it("ignore un match terminé dont un score est null", () => {
      const stats = getPredictionStats([
        pick(atlDet, "home"), // bon
        pick(gswBos, "visitor"), // mauvais
        pick(missingScoreFinalGame, "visitor"),
      ]);

      expect(stats).toEqual({ finished: 2, correct: 1, successRate: 0.5 });
    });

    it("ignore les quatre cas ensemble, au milieu de matchs terminés normaux", () => {
      const stats = getPredictionStats([
        pick(atlDet, "home"), // bon
        pick(postponedGame, "visitor"),
        pick(chiDen, "visitor"), // bon
        pick(canceledGame, "home"),
        pick(tiedFinalGame, "visitor"),
        pick(gswBos, "visitor"), // mauvais
        pick(missingScoreFinalGame, "visitor"),
      ]);

      expect(stats.finished).toBe(3);
      expect(stats.correct).toBe(2);
      expect(stats.successRate).toBeCloseTo(2 / 3);
    });
  });
});
