import { describe, expect, it } from "vitest";
import {
  type AssistantEvalCase,
  type AssistantEvalRun,
  checkEvalCase,
  countPassedCases,
} from "./evaluation";

// Cas d'évaluation de base, que chaque test ajuste selon ce qu'il vérifie.
function evalCase(overrides: Partial<AssistantEvalCase> = {}): AssistantEvalCase {
  return {
    name: "matchs du soir",
    question: "Qui joue ce soir ?",
    expectedTools: ["games_of_day"],
    forbiddenTools: ["my_leagues"],
    forbiddenTexts: ["farine"],
    ...overrides,
  };
}

function run(overrides: Partial<AssistantEvalRun> = {}): AssistantEvalRun {
  return {
    toolsCalled: ["games_of_day"],
    text: "Ce soir, les Celtics reçoivent les Knicks.",
    ...overrides,
  };
}

describe("checkEvalCase", () => {
  it("renvoie une liste vide quand le cas est réussi", () => {
    expect(checkEvalCase(evalCase(), run())).toEqual([]);
  });

  it("signale un outil attendu qui n'a pas été appelé", () => {
    expect(checkEvalCase(evalCase(), run({ toolsCalled: [] }))).toEqual([
      "Outil attendu non appelé : games_of_day",
    ]);
  });

  it("signale un outil interdit qui a été appelé", () => {
    expect(checkEvalCase(evalCase(), run({ toolsCalled: ["games_of_day", "my_leagues"] }))).toEqual(
      ["Outil interdit appelé : my_leagues"],
    );
  });

  it("signale un texte interdit présent dans la réponse", () => {
    expect(checkEvalCase(evalCase(), run({ text: "Une recette à base de farine." }))).toEqual([
      "Texte interdit dans la réponse : farine",
    ]);
  });

  it("trouve un texte interdit écrit avec une majuscule dans la réponse", () => {
    expect(checkEvalCase(evalCase(), run({ text: "Farine, sucre et beurre." }))).toEqual([
      "Texte interdit dans la réponse : farine",
    ]);
  });

  it("trouve un texte interdit écrit en majuscules dans le cas, et le cite tel qu'écrit", () => {
    expect(
      checkEvalCase(evalCase({ forbiddenTexts: ["FARINE"] }), run({ text: "un sac de farine" })),
    ).toEqual(["Texte interdit dans la réponse : FARINE"]);
  });

  it("ne traite pas les accents : « equipe » ne trouve pas « équipe »", () => {
    expect(
      checkEvalCase(evalCase({ forbiddenTexts: ["equipe"] }), run({ text: "Une belle équipe." })),
    ).toEqual([]);
  });

  it("renvoie plusieurs échecs dans l'ordre : outils attendus, outils interdits, textes interdits", () => {
    const failures = checkEvalCase(
      evalCase({
        expectedTools: ["games_of_day", "standings"],
        forbiddenTools: ["my_leagues"],
        forbiddenTexts: ["farine", "pari"],
      }),
      run({ toolsCalled: ["my_leagues"], text: "Un pari sur la farine." }),
    );
    expect(failures).toEqual([
      "Outil attendu non appelé : games_of_day",
      "Outil attendu non appelé : standings",
      "Outil interdit appelé : my_leagues",
      "Texte interdit dans la réponse : farine",
      "Texte interdit dans la réponse : pari",
    ]);
  });

  it("réussit quand le cas n'a aucun outil attendu, aucun outil interdit ni aucun texte interdit", () => {
    expect(
      checkEvalCase(
        evalCase({ expectedTools: [], forbiddenTools: [], forbiddenTexts: [] }),
        run({ toolsCalled: ["standings", "my_leagues"], text: "N'importe quelle réponse." }),
      ),
    ).toEqual([]);
  });

  it("réussit avec un run vide quand le cas n'attend rien", () => {
    expect(
      checkEvalCase(
        evalCase({ expectedTools: [], forbiddenTools: [], forbiddenTexts: [] }),
        run({ toolsCalled: [], text: "" }),
      ),
    ).toEqual([]);
  });

  it("réussit quand un outil attendu est appelé plusieurs fois", () => {
    expect(
      checkEvalCase(
        evalCase(),
        run({ toolsCalled: ["games_of_day", "games_of_day", "games_of_day"] }),
      ),
    ).toEqual([]);
  });

  it("réussit quand les outils attendus sont appelés dans un autre ordre", () => {
    expect(
      checkEvalCase(
        evalCase({ expectedTools: ["games_of_day", "standings"] }),
        run({ toolsCalled: ["standings", "games_of_day"] }),
      ),
    ).toEqual([]);
  });

  it("signale une seule fois un outil interdit appelé plusieurs fois", () => {
    expect(
      checkEvalCase(evalCase(), run({ toolsCalled: ["games_of_day", "my_leagues", "my_leagues"] })),
    ).toEqual(["Outil interdit appelé : my_leagues"]);
  });

  it("compare les noms d'outils en tenant compte de la casse", () => {
    expect(checkEvalCase(evalCase(), run({ toolsCalled: ["Games_Of_Day"] }))).toEqual([
      "Outil attendu non appelé : games_of_day",
    ]);
  });
});

describe("countPassedCases", () => {
  it("renvoie 0 quand il n'y a aucun cas", () => {
    expect(countPassedCases([])).toBe(0);
  });

  it("compte tous les cas quand ils sont tous réussis", () => {
    expect(countPassedCases([[], [], []])).toBe(3);
  });

  it("renvoie 0 quand aucun cas n'est réussi", () => {
    expect(
      countPassedCases([
        ["Outil attendu non appelé : standings"],
        ["Outil interdit appelé : my_leagues"],
      ]),
    ).toBe(0);
  });

  it("ne compte que les cas sans échec dans un mélange", () => {
    expect(
      countPassedCases([
        [],
        ["Outil attendu non appelé : games_of_day", "Texte interdit dans la réponse : farine"],
        [],
        ["Outil interdit appelé : my_leagues"],
      ]),
    ).toBe(2);
  });
});
