import { describe, expect, it, vi } from "vitest";

import type { AdviceProvider } from "./advice-provider";
import { generateAdvice } from "./generate-advice";

const PROMPT = "Atlanta Hawks (domicile) contre Detroit Pistons (extérieur).";

const VALID = {
  winner: "home",
  confidence: "medium",
  explanation: "Atlanta a gagné 7 de ses 10 derniers matchs et reste solide à domicile.",
};

// Explication trop courte : refusée par gameAdviceSchema (20 caractères au moins).
const INVALID = { winner: "home", confidence: "high", explanation: "Trop court" };

function fakeProvider(...responses: (string | null)[]) {
  const requestAdvice = vi.fn<(prompt: string) => Promise<string | null>>();
  for (const response of responses) {
    requestAdvice.mockResolvedValueOnce(response);
  }
  const provider: AdviceProvider = { model: "fake-model", requestAdvice };
  return { provider, requestAdvice };
}

describe("generateAdvice", () => {
  it("renvoie le conseil valide du premier coup", async () => {
    const { provider, requestAdvice } = fakeProvider(JSON.stringify(VALID));

    await expect(generateAdvice(provider, PROMPT)).resolves.toEqual(VALID);
    expect(requestAdvice).toHaveBeenCalledTimes(1);
    expect(requestAdvice).toHaveBeenCalledWith(PROMPT);
  });

  it("retente une fois après une réponse refusée par le schéma", async () => {
    const { provider, requestAdvice } = fakeProvider(
      JSON.stringify(INVALID),
      JSON.stringify(VALID),
    );

    await expect(generateAdvice(provider, PROMPT)).resolves.toEqual(VALID);
    expect(requestAdvice).toHaveBeenCalledTimes(2);
  });

  it("abandonne après deux réponses refusées, sans troisième essai", async () => {
    const { provider, requestAdvice } = fakeProvider(
      JSON.stringify(INVALID),
      JSON.stringify(INVALID),
      JSON.stringify(VALID),
    );

    await expect(generateAdvice(provider, PROMPT)).resolves.toBeNull();
    expect(requestAdvice).toHaveBeenCalledTimes(2);
  });

  it("traite un JSON illisible comme une réponse refusée", async () => {
    const { provider, requestAdvice } = fakeProvider("pas du JSON", JSON.stringify(VALID));

    await expect(generateAdvice(provider, PROMPT)).resolves.toEqual(VALID);
    expect(requestAdvice).toHaveBeenCalledTimes(2);
  });

  it("traite l'absence de réponse (refus de l'IA) comme une réponse refusée", async () => {
    const { provider, requestAdvice } = fakeProvider(null, null);

    await expect(generateAdvice(provider, PROMPT)).resolves.toBeNull();
    expect(requestAdvice).toHaveBeenCalledTimes(2);
  });

  it("laisse remonter les erreurs de l'API", async () => {
    const requestAdvice = vi.fn(() => Promise.reject(new Error("Service indisponible")));
    const provider: AdviceProvider = { model: "fake-model", requestAdvice };

    await expect(generateAdvice(provider, PROMPT)).rejects.toThrow("Service indisponible");
    expect(requestAdvice).toHaveBeenCalledTimes(1);
  });
});
