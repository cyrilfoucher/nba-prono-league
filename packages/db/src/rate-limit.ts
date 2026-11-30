import type { PrismaClient } from "./generated/prisma/client";

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
}

interface CounterRow {
  count: number;
  windowStart: bigint;
}

// Fenêtre fixe qui commence à windowStart. Une seule requête atomique, pour que des
// tentatives simultanées ne passent pas entre lecture et écriture.
export async function consumeRateLimit(
  db: Pick<PrismaClient, "$queryRaw">,
  key: string,
  windowMs: number,
  max: number,
): Promise<RateLimitResult> {
  const now = Date.now();
  const expiredBefore = BigInt(now - windowMs);
  const rows = await db.$queryRaw<CounterRow[]>`
    INSERT INTO "auth_attempt" ("key", "count", "windowStart")
    VALUES (${key}, 1, ${BigInt(now)})
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE
        WHEN "auth_attempt"."windowStart" <= ${expiredBefore} THEN 1
        ELSE "auth_attempt"."count" + 1
      END,
      "windowStart" = CASE
        WHEN "auth_attempt"."windowStart" <= ${expiredBefore} THEN ${BigInt(now)}
        ELSE "auth_attempt"."windowStart"
      END
    RETURNING "count", "windowStart"
  `;
  const row = rows[0];
  if (!row) {
    throw new Error(`Compteur introuvable après l'écriture de « ${key} ».`);
  }
  if (row.count <= max) {
    return { allowed: true, retryAfterSeconds: 0 };
  }
  const windowEnd = Number(row.windowStart) + windowMs;
  return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((windowEnd - now) / 1000)) };
}
