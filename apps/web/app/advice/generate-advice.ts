import { gameAdviceSchema, type GameAdvice } from "@repo/core";

import type { AdviceProvider } from "./advice-provider";

// Une réponse refusée par le schéma est retentée une fois, puis abandonnée.
const MAX_ATTEMPTS = 2;

function parseAdvice(text: string | null): GameAdvice | null {
  if (text === null) {
    return null;
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return null;
  }
  const result = gameAdviceSchema.safeParse(json);
  return result.success ? result.data : null;
}

export async function generateAdvice(
  provider: AdviceProvider,
  prompt: string,
): Promise<GameAdvice | null> {
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const advice = parseAdvice(await provider.requestAdvice(prompt));
    if (advice !== null) {
      return advice;
    }
  }
  return null;
}
