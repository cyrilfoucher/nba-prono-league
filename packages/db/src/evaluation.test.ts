import { describe, expect, it, vi } from "vitest";

import { getLeagueWithoutUser, getUserIdByUsername } from "./evaluation";
import type { Prisma, PrismaClient } from "./generated/prisma/client";

function createFakeDb(options: { user?: unknown; league?: unknown }) {
  const findUnique = vi.fn<(args: Prisma.UserFindUniqueArgs) => Promise<unknown>>(() =>
    Promise.resolve(options.user ?? null),
  );
  const findFirst = vi.fn<(args: Prisma.LeagueFindFirstArgs) => Promise<unknown>>(() =>
    Promise.resolve(options.league ?? null),
  );
  // Seuls user.findUnique et league.findFirst sont utilisés : le reste de PrismaClient est inutile ici.
  const db = { user: { findUnique }, league: { findFirst } } as unknown as PrismaClient;
  return { db, findUnique, findFirst };
}

describe("getUserIdByUsername", () => {
  it("cherche le pseudo par égalité exacte, en minuscules", async () => {
    const { db, findUnique } = createFakeDb({ user: { id: "user-1" } });

    await expect(getUserIdByUsername(db, "Demo")).resolves.toBe("user-1");
    expect(findUnique).toHaveBeenCalledWith({
      where: { username: "demo" },
      select: { id: true },
    });
  });

  it("renvoie null si le compte n'existe pas", async () => {
    const { db } = createFakeDb({});

    await expect(getUserIdByUsername(db, "Demo")).resolves.toBeNull();
  });
});

describe("getLeagueWithoutUser", () => {
  it("cherche une ligue non vide dont le joueur n'est pas membre", async () => {
    const { db, findFirst } = createFakeDb({});

    await getLeagueWithoutUser(db, "user-1");

    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { members: { some: {}, none: { userId: "user-1" } } },
      }),
    );
  });

  it("renvoie l'identifiant de la ligue et le pseudo affiché du premier membre", async () => {
    const { db } = createFakeDb({
      league: {
        id: "league-1",
        members: [{ user: { name: "Nom", username: "pseudo", displayUsername: "Pseudo" } }],
      },
    });

    await expect(getLeagueWithoutUser(db, "user-1")).resolves.toEqual({
      leagueId: "league-1",
      memberUsername: "Pseudo",
    });
  });

  it("se rabat sur le pseudo en minuscules sans pseudo affiché", async () => {
    const { db } = createFakeDb({
      league: {
        id: "league-1",
        members: [{ user: { name: "Nom", username: "pseudo", displayUsername: null } }],
      },
    });

    await expect(getLeagueWithoutUser(db, "user-1")).resolves.toEqual({
      leagueId: "league-1",
      memberUsername: "pseudo",
    });
  });

  it("renvoie null s'il n'existe aucune ligue de ce genre", async () => {
    const { db } = createFakeDb({});

    await expect(getLeagueWithoutUser(db, "user-1")).resolves.toBeNull();
  });
});
