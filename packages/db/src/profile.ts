import type { PrismaClient } from "./generated/prisma/client";
import { getLeaguesOfUser, type LeagueSummary } from "./leagues";

export interface UserProfile {
  createdAt: Date;
  leagues: LeagueSummary[];
}

export async function getProfileOfUser(
  db: PrismaClient,
  userId: string,
): Promise<UserProfile | null> {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { createdAt: true },
  });
  if (!user) {
    return null;
  }
  const leagues = await getLeaguesOfUser(db, userId);
  return { createdAt: user.createdAt, leagues };
}
