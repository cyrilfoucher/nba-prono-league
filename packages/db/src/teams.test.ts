import { describe, expect, it, vi } from "vitest";

import type { Prisma, PrismaClient } from "./generated/prisma/client";
import { getTeam, getTeams } from "./teams";

const LAKERS = { id: 14, name: "Los Angeles Lakers", abbreviation: "LAL", conference: "West" };

function createFakeDb() {
  const findMany = vi.fn<(args: Prisma.TeamFindManyArgs) => Promise<unknown>>(() =>
    Promise.resolve([LAKERS]),
  );
  const findUnique = vi.fn<(args: Prisma.TeamFindUniqueArgs) => Promise<unknown>>(() =>
    Promise.resolve(LAKERS),
  );
  // Seuls team.findMany et team.findUnique sont utilisés : le reste de PrismaClient est inutile ici.
  const db = { team: { findMany, findUnique } } as unknown as PrismaClient;
  return { db, findMany, findUnique };
}

describe("getTeams", () => {
  it("lit toutes les équipes triées par nom", async () => {
    const { db, findMany } = createFakeDb();

    await expect(getTeams(db)).resolves.toEqual([LAKERS]);
    expect(findMany).toHaveBeenCalledWith({ orderBy: { name: "asc" } });
  });
});

describe("getTeam", () => {
  it("cherche l'équipe par son identifiant", async () => {
    const { db, findUnique } = createFakeDb();

    await expect(getTeam(db, 14)).resolves.toEqual(LAKERS);
    expect(findUnique).toHaveBeenCalledWith({ where: { id: 14 } });
  });
});
