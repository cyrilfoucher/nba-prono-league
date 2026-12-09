import type { PrismaClient } from "./generated/prisma/client";

interface CountRow {
  count: number;
}

// Compte une question du joueur pour le jour `today` (jour de Paris AAAA-MM-JJ) et renvoie le
// total du jour, question en cours comprise. Une seule requête atomique : deux questions
// simultanées ne peuvent pas lire le même total.
export async function countAssistantQuestion(
  db: Pick<PrismaClient, "$queryRaw">,
  userId: string,
  today: string,
): Promise<number> {
  const rows = await db.$queryRaw<CountRow[]>`
    INSERT INTO "assistant_question_count" ("userId", "day", "count")
    VALUES (${userId}, ${today}, 1)
    ON CONFLICT ("userId", "day") DO UPDATE SET
      "count" = "assistant_question_count"."count" + 1
    RETURNING "count"
  `;
  const row = rows[0];
  if (!row) {
    throw new Error("Compteur de questions introuvable après l'écriture.");
  }
  return row.count;
}
