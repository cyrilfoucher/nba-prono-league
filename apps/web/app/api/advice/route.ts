import { buildAdvicePrompt, type Game } from "@repo/core";
import { getFinalGamesOfSeason, getGamesNeedingAdvice, prisma, saveGameAdvice } from "@repo/db";

import type { AdviceProvider } from "../../advice/advice-provider";
import { createAnthropicProvider } from "../../advice/anthropic-provider";
import { generateAdvice } from "../../advice/generate-advice";
import { isAuthorized, missingEnvResponse, readEnv } from "../protected-route";

// Les matchs sont traités en parallèle et chaque appel à l'IA est borné dans
// anthropic-provider.ts : un match prend au pire environ 40 s.
export const maxDuration = 60;

type AdviceOutcome = "generated" | "already-exists" | "abandoned";

// Seuls le nom et le statut HTTP sont journalisés : le message peut reprendre la requête envoyée.
function describeError(error: unknown): { name: string; status?: number } {
  const name = error instanceof Error ? error.name : "UnknownError";
  if (typeof error === "object" && error !== null && "status" in error) {
    const { status } = error;
    if (typeof status === "number") {
      return { name, status };
    }
  }
  return { name };
}

async function adviseGame(
  provider: AdviceProvider,
  game: Game,
  seasonGames: Game[],
): Promise<AdviceOutcome> {
  const advice = await generateAdvice(provider, buildAdvicePrompt(game, seasonGames));
  if (advice === null) {
    return "abandoned";
  }
  const saved = await saveGameAdvice(prisma, game.id, advice, provider.model);
  return saved ? "generated" : "already-exists";
}

export async function GET(request: Request): Promise<Response> {
  const secret = readEnv("ADVICE_SECRET");
  if (secret === null) {
    return missingEnvResponse("ADVICE_SECRET");
  }

  if (!isAuthorized(request, secret)) {
    return Response.json({ error: "Non autorisé" }, { status: 401 });
  }

  const apiKey = readEnv("ANTHROPIC_API_KEY");
  if (apiKey === null) {
    return missingEnvResponse("ANTHROPIC_API_KEY");
  }
  if (readEnv("DATABASE_URL") === null) {
    return missingEnvResponse("DATABASE_URL");
  }

  let games: Game[];
  let seasonGames: Game[];
  try {
    games = await getGamesNeedingAdvice(prisma, new Date());
    if (games.length === 0) {
      return Response.json({ generated: 0, failed: 0 });
    }
    seasonGames = await getFinalGamesOfSeason(prisma);
  } catch (error) {
    console.error("Échec de la lecture des matchs en base", describeError(error));
    return Response.json({ error: "Échec de la lecture en base" }, { status: 500 });
  }

  const provider = createAnthropicProvider(apiKey);
  const results = await Promise.allSettled(
    games.map((game) => adviseGame(provider, game, seasonGames)),
  );

  let generated = 0;
  let failed = 0;
  results.forEach((result, index) => {
    const gameId = games[index]?.id;
    if (result.status === "rejected") {
      failed++;
      console.error("Échec du conseil d'un match", { gameId, ...describeError(result.reason) });
    } else if (result.value === "abandoned") {
      failed++;
      console.error("Conseil abandonné : deux réponses invalides, refusées ou coupées", { gameId });
    } else if (result.value === "generated") {
      generated++;
    }
  });

  return Response.json({ generated, failed });
}
