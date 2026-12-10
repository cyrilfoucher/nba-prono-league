import type { PrismaClient } from "./generated/prisma/client";

export interface LeagueWithoutUser {
  leagueId: string;
  // Pseudo d'un membre, tel que l'appli l'affiche.
  memberUsername: string;
}

// Égalité exacte, jamais de motif : la colonne username est rangée en minuscules par Better Auth.
export async function getUserIdByUsername(
  db: PrismaClient,
  username: string,
): Promise<string | null> {
  const user = await db.user.findUnique({
    where: { username: username.toLowerCase() },
    select: { id: true },
  });
  return user?.id ?? null;
}

// Une ligue dont userId n'est pas membre, avec le pseudo de son premier membre ; null s'il n'y en a pas.
export async function getLeagueWithoutUser(
  db: PrismaClient,
  userId: string,
): Promise<LeagueWithoutUser | null> {
  const league = await db.league.findFirst({
    where: { members: { some: {}, none: { userId } } },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      members: {
        orderBy: { joinedAt: "asc" },
        take: 1,
        select: { user: { select: { name: true, username: true, displayUsername: true } } },
      },
    },
  });
  const member = league?.members[0];
  if (league === null || member === undefined) {
    return null;
  }
  return {
    leagueId: league.id,
    memberUsername: member.user.displayUsername ?? member.user.username ?? member.user.name,
  };
}
