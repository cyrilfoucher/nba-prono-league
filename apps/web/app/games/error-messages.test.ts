import { describe, expect, it } from "vitest";

import { getPredictionErrorMessage } from "./error-messages";

describe("getPredictionErrorMessage", () => {
  it("signale un match dont les pronostics sont fermés", () => {
    expect(getPredictionErrorMessage("prediction-locked")).toBe("Pronostics fermés pour ce match.");
  });

  it("signale un match inconnu", () => {
    expect(getPredictionErrorMessage("game-not-found")).toBe("Match introuvable.");
  });

  it("signale un pronostic mal formé", () => {
    expect(getPredictionErrorMessage("invalid")).toBe("Pronostic invalide.");
  });
});
