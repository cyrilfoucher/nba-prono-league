import type { Team } from "@repo/core";

import type { PrismaClient } from "./generated/prisma/client";

export async function getTeams(db: PrismaClient): Promise<Team[]> {
  return db.team.findMany({ orderBy: { name: "asc" } });
}

export async function getTeam(db: PrismaClient, teamId: number): Promise<Team | null> {
  return db.team.findUnique({ where: { id: teamId } });
}
