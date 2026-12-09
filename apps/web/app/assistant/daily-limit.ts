import {
  ASSISTANT_DAILY_QUESTION_LIMIT,
  ASSISTANT_DEMO_DAILY_QUESTION_LIMIT,
  hasReachedDailyQuestionLimit,
} from "@repo/core";
import { countAssistantQuestion, type PrismaClient } from "@repo/db";

import type { CurrentUser } from "../accounts/session";

// Le compte de démo, partagé par tous les visiteurs, a un seul compteur et une limite plus haute.
export function getDailyQuestionLimit(user: Pick<CurrentUser, "isDemo">): number {
  return user.isDemo ? ASSISTANT_DEMO_DAILY_QUESTION_LIMIT : ASSISTANT_DAILY_QUESTION_LIMIT;
}

export function getDailyLimitMessage(limit: number): string {
  return `Limite de ${String(limit)} questions par jour atteinte. Nouvel essai possible demain.`;
}

// Compte la question avant tout appel à l'IA. Renvoie le message à afficher si la limite est
// atteinte, sinon null. `today` : jour de Paris (AAAA-MM-JJ).
export async function consumeDailyQuestion(
  db: PrismaClient,
  user: Pick<CurrentUser, "id" | "isDemo">,
  today: string,
): Promise<string | null> {
  const count = await countAssistantQuestion(db, user.id, today);
  const limit = getDailyQuestionLimit(user);
  // count inclut la question en cours : les questions posées avant elle sont count - 1.
  return hasReachedDailyQuestionLimit(count - 1, limit) ? getDailyLimitMessage(limit) : null;
}
