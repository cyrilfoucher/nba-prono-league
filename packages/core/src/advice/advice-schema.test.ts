import { describe, expect, it } from "vitest";
import { gameAdviceSchema } from "./advice-schema";

const validAdvice = {
  winner: "home",
  confidence: "medium",
  explanation: "Atlanta Hawks gagne souvent à domicile et Detroit Pistons perd à l'extérieur.",
};

describe("gameAdviceSchema", () => {
  it("accepte une réponse valide", () => {
    expect(gameAdviceSchema.parse(validAdvice)).toEqual(validAdvice);
  });

  it("accepte visitor et chaque niveau de confiance", () => {
    for (const confidence of ["low", "medium", "high"]) {
      const advice = { ...validAdvice, winner: "visitor", confidence };
      expect(gameAdviceSchema.safeParse(advice).success).toBe(true);
    }
  });

  it("refuse un vainqueur invalide", () => {
    expect(gameAdviceSchema.safeParse({ ...validAdvice, winner: "draw" }).success).toBe(false);
    expect(gameAdviceSchema.safeParse({ ...validAdvice, winner: "Atlanta Hawks" }).success).toBe(
      false,
    );
  });

  it("refuse une confiance invalide", () => {
    expect(gameAdviceSchema.safeParse({ ...validAdvice, confidence: "very high" }).success).toBe(
      false,
    );
    expect(gameAdviceSchema.safeParse({ ...validAdvice, confidence: 0.8 }).success).toBe(false);
  });

  it("refuse une réponse incomplète ou nulle", () => {
    expect(gameAdviceSchema.safeParse({ winner: "home", confidence: "low" }).success).toBe(false);
    expect(gameAdviceSchema.safeParse({ ...validAdvice, explanation: null }).success).toBe(false);
    expect(gameAdviceSchema.safeParse(null).success).toBe(false);
  });

  it("refuse une explication de 19 caractères", () => {
    const explanation = "a".repeat(19);
    expect(gameAdviceSchema.safeParse({ ...validAdvice, explanation }).success).toBe(false);
  });

  it("accepte une explication d'exactement 20 caractères", () => {
    const explanation = "a".repeat(20);
    expect(gameAdviceSchema.safeParse({ ...validAdvice, explanation }).success).toBe(true);
  });

  it("accepte une explication d'exactement 280 caractères", () => {
    const explanation = "a".repeat(280);
    expect(gameAdviceSchema.safeParse({ ...validAdvice, explanation }).success).toBe(true);
  });

  it("refuse une explication de 281 caractères", () => {
    const explanation = "a".repeat(281);
    expect(gameAdviceSchema.safeParse({ ...validAdvice, explanation }).success).toBe(false);
  });

  it("retire les espaces autour de l'explication avant de mesurer sa longueur", () => {
    const twenty = "a".repeat(20);
    expect(gameAdviceSchema.parse({ ...validAdvice, explanation: `   ${twenty}   ` })).toEqual({
      ...validAdvice,
      explanation: twenty,
    });
  });

  it("refuse une explication trop courte une fois les espaces retirés", () => {
    const explanation = `${" ".repeat(10)}${"a".repeat(19)}${" ".repeat(10)}`;
    expect(gameAdviceSchema.safeParse({ ...validAdvice, explanation }).success).toBe(false);
  });

  it("accepte 280 caractères entourés d'espaces, mesurés après le trim", () => {
    const explanation = `  ${"a".repeat(280)}  `;
    expect(gameAdviceSchema.safeParse({ ...validAdvice, explanation }).success).toBe(true);
  });
});
