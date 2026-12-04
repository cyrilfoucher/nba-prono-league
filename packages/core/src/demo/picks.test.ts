import { describe, expect, it } from "vitest";

import { getDemoPick, getDemoScore, type DemoGame } from "./picks";

function finalGame(id: number, homeScore: number, visitorScore: number): DemoGame {
  return { id, status: "final", homeScore, visitorScore };
}

describe("getDemoScore", () => {
  it("renvoie toujours le même nombre pour le même texte", () => {
    expect(getDemoScore("Lucas:18422")).toBe(getDemoScore("Lucas:18422"));
  });

  it("renvoie un entier entre 0 et 99", () => {
    for (let id = 0; id < 500; id++) {
      const score = getDemoScore(`Lucas:${id}`);
      expect(Number.isInteger(score)).toBe(true);
      expect(score).toBeGreaterThanOrEqual(0);
      expect(score).toBeLessThanOrEqual(99);
    }
  });

  it("tient compte de l'ordre des caractères", () => {
    expect(getDemoScore("ab")).not.toBe(getDemoScore("ba"));
  });

  it("ne forme pas de suite régulière sur des ids de match consécutifs", () => {
    const scores = Array.from({ length: 20 }, (_, i) => getDemoScore(`Lucas:${18000 + i}`));
    const steps = new Set(
      scores.slice(1).map((score, i) => (score - (scores[i] ?? 0) + 100) % 100),
    );
    expect(steps.size).toBeGreaterThan(10);
  });
});

describe("getDemoPick", () => {
  it("choisit toujours le même camp pour le même joueur et le même match", () => {
    const game = finalGame(42, 110, 100);
    expect(getDemoPick("Lucas", 60, game)).toBe(getDemoPick("Lucas", 60, game));
  });

  it("choisit toujours le vainqueur avec une réussite de 100 %", () => {
    for (let id = 0; id < 100; id++) {
      expect(getDemoPick("Lucas", 100, finalGame(id, 110, 100))).toBe("home");
      expect(getDemoPick("Lucas", 100, finalGame(id, 90, 100))).toBe("visitor");
    }
  });

  it("choisit toujours le perdant avec une réussite de 0 %", () => {
    for (let id = 0; id < 100; id++) {
      expect(getDemoPick("Lucas", 0, finalGame(id, 110, 100))).toBe("visitor");
    }
  });

  it("approche le taux de réussite demandé sur beaucoup de matchs", () => {
    const games = Array.from({ length: 1000 }, (_, id) => finalGame(id, 110, 100));
    const correct = games.filter((game) => getDemoPick("Lucas", 60, game) === "home").length;
    expect(correct).toBeGreaterThan(520);
    expect(correct).toBeLessThan(680);
  });

  it("choisit un camp pour un match pas encore joué", () => {
    const game: DemoGame = { id: 7, status: "scheduled", homeScore: null, visitorScore: null };
    expect(["home", "visitor"]).toContain(getDemoPick("Lucas", 60, game));
  });

  it("donne des choix différents à deux joueurs sur les mêmes matchs", () => {
    const games = Array.from({ length: 50 }, (_, id) => finalGame(id, 110, 100));
    const lucas = games.map((game) => getDemoPick("Lucas", 50, game));
    const emma = games.map((game) => getDemoPick("Emma", 50, game));
    expect(lucas).not.toEqual(emma);
  });
});
