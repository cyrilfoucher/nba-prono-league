import { consumeRateLimit, prisma } from "@repo/db";
import { cache } from "react";

import { getTooManyAttemptsMessage } from "../accounts/rate-limit";

const MINUTE = 60_000;

// Sans limite, un joueur pourrait essayer des codes en masse pour trouver des ligues.
// Une adhésion consomme 3 essais par le formulaire (recherche, confirmation, clic final),
// 2 par un lien partagé, plus un à chaque rechargement de la confirmation.
export const JOIN_LEAGUE_LIMIT = { windowMs: 15 * MINUTE, max: 10 };

export function getJoinLeagueRateLimitKey(userId: string): string {
  return `rl:user:${userId}:join-league`;
}

// Compte un essai de code d'invitation. Renvoie le message à afficher si la limite est
// atteinte, sinon null.
export async function consumeJoinLeagueAttempt(userId: string): Promise<string | null> {
  const { windowMs, max } = JOIN_LEAGUE_LIMIT;
  const result = await consumeRateLimit(prisma, getJoinLeagueRateLimitKey(userId), windowMs, max);
  return result.allowed ? null : getTooManyAttemptsMessage(result.retryAfterSeconds);
}

// Pour une page : plusieurs appels pendant un même rendu ne comptent qu'un essai.
export const consumeJoinLeagueAttemptOncePerRender = cache(consumeJoinLeagueAttempt);
