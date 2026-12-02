import { describe, expect, it, vi } from "vitest";

import type { Prisma, PrismaClient } from "./generated/prisma/client";
import { getProfileOfUser } from "./profile";

const CREATED_AT = new Date("2026-11-30T15:00:00.000Z");

const USER = { email: "joueur@example.com", createdAt: CREATED_AT };

const LEAGUE_ROW = {
  id: "league-1",
  name: "Les Dunkers",
  inviteCode: "ABC234",
  creatorId: "user-1",
  createdAt: CREATED_AT,
  _count: { members: 4 },
};

function createFakeDb(user: unknown, leagueRows: unknown[] = []) {
  const findUnique = vi.fn<(args: Prisma.UserFindUniqueArgs) => Promise<unknown>>(() =>
    Promise.resolve(user),
  );
  const findMany = vi.fn<(args: Prisma.LeagueFindManyArgs) => Promise<unknown[]>>(() =>
    Promise.resolve(leagueRows),
  );
  // getProfileOfUser n'utilise que user.findUnique et league.findMany (via getLeaguesOfUser).
  const db = { user: { findUnique }, league: { findMany } } as unknown as PrismaClient;
  return { db, findUnique, findMany };
}

describe("getProfileOfUser", () => {
  it("renvoie l'e-mail, la date d'inscription et les ligues du joueur", async () => {
    const { db, findUnique, findMany } = createFakeDb(USER, [LEAGUE_ROW]);

    const result = await getProfileOfUser(db, "user-1");

    expect(findUnique.mock.calls[0]?.[0].where).toEqual({ id: "user-1" });
    expect(findUnique.mock.calls[0]?.[0].select).toEqual({ email: true, createdAt: true });
    expect(findMany.mock.calls[0]?.[0].where).toEqual({ members: { some: { userId: "user-1" } } });
    expect(result).toEqual({
      email: "joueur@example.com",
      createdAt: CREATED_AT,
      leagues: [
        {
          id: "league-1",
          name: "Les Dunkers",
          inviteCode: "ABC234",
          createdAt: CREATED_AT,
          isCreator: true,
          memberCount: 4,
        },
      ],
    });
  });

  it("renvoie une liste de ligues vide pour un joueur sans ligue", async () => {
    const { db } = createFakeDb(USER);

    expect((await getProfileOfUser(db, "user-1"))?.leagues).toEqual([]);
  });

  it("renvoie null sans lire les ligues quand le joueur n'existe pas", async () => {
    const { db, findMany } = createFakeDb(null);

    expect(await getProfileOfUser(db, "inconnu")).toBeNull();
    expect(findMany).not.toHaveBeenCalled();
  });
});
