import type { PrismaClient } from "./generated/prisma/client";
import { getLeaguesOfUser, type LeagueSummary } from "./leagues";

export interface UserProfile {
  email: string;
  createdAt: Date;
  leagues: LeagueSummary[];
}

export async function getProfileOfUser(
  db: PrismaClient,
  userId: string,
): Promise<UserProfile | null> {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { email: true, createdAt: true },
  });
  if (!user) {
    return null;
  }
  const leagues = await getLeaguesOfUser(db, userId);
  return { email: user.email, createdAt: user.createdAt, leagues };
}
