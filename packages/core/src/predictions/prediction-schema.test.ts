import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { gamesResponseSchema } from "../balldontlie/schemas";
import { predictionInputSchema, type PredictionInput } from "./prediction-schema";

const GAME_ID_INT32_MESSAGE = "L'identifiant d'un match doit être un entier de 32 bits.";
const GAME_ID_POSITIVE_MESSAGE = "L'identifiant d'un match doit être positif.";
const PICK_MESSAGE = "Le vainqueur choisi doit être l'équipe à domicile ou à l'extérieur.";

const fixture = gamesResponseSchema.parse(
  JSON.parse(
    readFileSync(new URL("../balldontlie/fixtures/games-2026-11-22.json", import.meta.url), "utf8"),
  ),
);

function realGameId(): number {
  const game = fixture.data[0];
  if (!game) {
    throw new Error("La fixture ne contient aucun match");
  }
  return game.id;
}

const validInput: PredictionInput = { gameId: realGameId(), pick: "home" };

// Chemin et message de chaque erreur, dans l'ordre où zod les donne.
function issuesFor(input: unknown): { path: PropertyKey[]; message: string }[] {
  const result = predictionInputSchema.safeParse(input);
  if (result.success) {
    return [];
  }
  return result.error.issues.map((issue) => ({ path: issue.path, message: issue.message }));
}

describe("predictionInputSchema", () => {
  it("accepte un prono sur un vrai match et renvoie les valeurs inchangées", () => {
    const result = predictionInputSchema.safeParse(validInput);
    expect(result.success).toBe(true);
    expect(result.data).toEqual(validInput);
  });

  describe("gameId", () => {
    it.each([1, 2_147_483_647])("accepte %d", (gameId) => {
      const result = predictionInputSchema.safeParse({ ...validInput, gameId });
      expect(result.success).toBe(true);
      expect(result.data).toEqual({ ...validInput, gameId });
    });

    it.each([0, -1])("refuse %d avec le message du positif", (gameId) => {
      expect(issuesFor({ ...validInput, gameId })).toEqual([
        { path: ["gameId"], message: GAME_ID_POSITIVE_MESSAGE },
      ]);
    });

    it("refuse un décimal", () => {
      expect(issuesFor({ ...validInput, gameId: 1.5 })).toEqual([
        { path: ["gameId"], message: GAME_ID_INT32_MESSAGE },
      ]);
    });

    it("refuse 2 147 483 648, juste au-delà de l'entier 32 bits", () => {
      expect(issuesFor({ ...validInput, gameId: 2_147_483_648 })).toEqual([
        { path: ["gameId"], message: GAME_ID_INT32_MESSAGE },
      ]);
    });

    it("refuse un identifiant en texte, sans le convertir", () => {
      expect(issuesFor({ ...validInput, gameId: "123" })).toEqual([
        { path: ["gameId"], message: GAME_ID_INT32_MESSAGE },
      ]);
    });

    it("refuse un identifiant absent", () => {
      expect(issuesFor({ pick: "home" })).toEqual([
        { path: ["gameId"], message: GAME_ID_INT32_MESSAGE },
      ]);
    });
  });

  describe("pick", () => {
    it.each(["home", "visitor"] as const)("accepte « %s »", (pick) => {
      const result = predictionInputSchema.safeParse({ ...validInput, pick });
      expect(result.success).toBe(true);
      expect(result.data).toEqual({ ...validInput, pick });
    });

    it.each(["draw", "HOME", ""])("refuse « %s »", (pick) => {
      expect(issuesFor({ ...validInput, pick })).toEqual([
        { path: ["pick"], message: PICK_MESSAGE },
      ]);
    });

    it("refuse un vainqueur absent", () => {
      expect(issuesFor({ gameId: validInput.gameId })).toEqual([
        { path: ["pick"], message: PICK_MESSAGE },
      ]);
    });
  });

  it("retire un champ inconnu au lieu de refuser le prono", () => {
    const result = predictionInputSchema.safeParse({ ...validInput, userId: "autre-joueur" });
    expect(result.success).toBe(true);
    expect(result.data).toEqual(validInput);
  });

  it("signale une erreur par champ quand les deux sont invalides", () => {
    expect(issuesFor({ gameId: "123", pick: "draw" })).toEqual([
      { path: ["gameId"], message: GAME_ID_INT32_MESSAGE },
      { path: ["pick"], message: PICK_MESSAGE },
    ]);
  });
});
