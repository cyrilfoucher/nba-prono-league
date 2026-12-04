import type {
  consumeRateLimit,
  createLeague,
  getLeagueByInviteCode,
  getLeagueCreatorUsername,
  joinLeague,
} from "@repo/db";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { CurrentUser } from "../accounts/session";
import { DEMO_RESTRICTION_MESSAGES } from "../demo/accounts";
import { createLeagueAction, joinLeagueAction } from "./actions";

const db = vi.hoisted(() => ({
  consumeRateLimit: vi.fn<typeof consumeRateLimit>(),
  createLeague: vi.fn<typeof createLeague>(),
  joinLeague: vi.fn<typeof joinLeague>(),
  getLeagueByInviteCode: vi.fn<typeof getLeagueByInviteCode>(),
  // Aucune ligue n'a de créateur de démo dans ces tests.
  getLeagueCreatorUsername: vi.fn<typeof getLeagueCreatorUsername>(() => Promise.resolve(null)),
}));

// Le vrai client Prisma n'est jamais chargé : aucune connexion à Neon.
vi.mock("@repo/db", () => ({ prisma: {}, ...db }));

const PLAYER: CurrentUser = { id: "user-1", displayName: "Joueur_1", isDemo: false };
const DEMO_USER: CurrentUser = { id: "demo-user-id", displayName: "Demo", isDemo: true };

// Évite de charger Better Auth : le joueur est toujours connecté dans ces tests.
const requireCurrentUser = vi.hoisted(() => vi.fn<(path: string) => Promise<CurrentUser>>());
vi.mock("../accounts/session", () => ({ requireCurrentUser }));

// redirect() de Next lève une exception : on fait de même pour pouvoir la vérifier.
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`redirect:${url}`);
  },
}));

function formDataWithCode(code: string): FormData {
  const formData = new FormData();
  formData.set("code", code);
  return formData;
}

describe("joinLeagueAction", () => {
  beforeEach(() => {
    requireCurrentUser.mockReset().mockResolvedValue(PLAYER);
    db.consumeRateLimit.mockReset();
    db.joinLeague.mockReset();
    db.getLeagueByInviteCode.mockReset();
    db.getLeagueCreatorUsername.mockReset().mockResolvedValue(null);
  });

  it("rejoint la ligue quand l'essai est autorisé", async () => {
    db.consumeRateLimit.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });
    db.joinLeague.mockResolvedValue({ ok: true, leagueId: "league-1" });

    await expect(joinLeagueAction({ code: "" }, formDataWithCode("abc234"))).rejects.toThrow(
      "redirect:/ligues/league-1",
    );
    expect(db.joinLeague).toHaveBeenCalledWith(expect.anything(), "user-1", "abc234");
  });

  it("n'appelle pas joinLeague et renvoie le message quand la limite est atteinte", async () => {
    db.consumeRateLimit.mockResolvedValue({ allowed: false, retryAfterSeconds: 240 });

    const state = await joinLeagueAction({ code: "" }, formDataWithCode("abc234"));

    expect(state).toEqual({
      code: "abc234",
      tooManyAttemptsMessage: "Trop de tentatives. Nouvel essai possible dans 4 minutes.",
    });
    expect(db.joinLeague).not.toHaveBeenCalled();
  });

  it("compte l'essai avant d'appeler joinLeague", async () => {
    const calls: string[] = [];
    db.consumeRateLimit.mockImplementation(() => {
      calls.push("consumeRateLimit");
      return Promise.resolve({ allowed: true, retryAfterSeconds: 0 });
    });
    db.joinLeague.mockImplementation(() => {
      calls.push("joinLeague");
      return Promise.resolve({ ok: false, error: "league-not-found" });
    });

    const state = await joinLeagueAction({ code: "" }, formDataWithCode("abc234"));

    expect(calls).toEqual(["consumeRateLimit", "joinLeague"]);
    expect(state).toEqual({ code: "abc234", error: "league-not-found" });
  });

  it("donne l'id de la ligue quand le joueur en est déjà membre", async () => {
    db.consumeRateLimit.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });
    db.joinLeague.mockResolvedValue({ ok: false, error: "already-member" });
    db.getLeagueByInviteCode.mockResolvedValue({ id: "league-1", name: "Ligue", memberCount: 3 });

    const state = await joinLeagueAction({ code: "" }, formDataWithCode("abc234"));

    expect(state).toEqual({ code: "abc234", error: "already-member", memberLeagueId: "league-1" });
  });
});

function formDataWithName(name: string): FormData {
  const formData = new FormData();
  formData.set("name", name);
  return formData;
}

function expectNoDatabaseAccess() {
  expect(db.consumeRateLimit).not.toHaveBeenCalled();
  expect(db.createLeague).not.toHaveBeenCalled();
  expect(db.getLeagueCreatorUsername).not.toHaveBeenCalled();
  expect(db.joinLeague).not.toHaveBeenCalled();
  expect(db.getLeagueByInviteCode).not.toHaveBeenCalled();
}

describe("refus au compte de démo", () => {
  beforeEach(() => {
    requireCurrentUser.mockReset().mockResolvedValue(DEMO_USER);
    for (const fn of Object.values(db)) {
      fn.mockReset();
    }
  });

  it("refuse createLeagueAction sans accès à la base", async () => {
    const state = await createLeagueAction({ name: "" }, formDataWithName("Les Dunkers"));

    expect(state).toEqual({
      name: "Les Dunkers",
      formError: DEMO_RESTRICTION_MESSAGES.createLeague,
    });
    expect(requireCurrentUser).toHaveBeenCalledExactlyOnceWith("/ligues/creer");
    expectNoDatabaseAccess();
  });

  it("refuse createLeagueAction avant de valider le nom", async () => {
    const state = await createLeagueAction({ name: "" }, formDataWithName("ab"));

    expect(state).toEqual({ name: "ab", formError: DEMO_RESTRICTION_MESSAGES.createLeague });
    expectNoDatabaseAccess();
  });

  it("refuse joinLeagueAction sans accès à la base, pas même au compteur", async () => {
    const state = await joinLeagueAction({ code: "" }, formDataWithCode(" abc234 "));

    expect(state).toEqual({ code: "abc234", formError: DEMO_RESTRICTION_MESSAGES.joinLeague });
    expectNoDatabaseAccess();
  });
});

describe("ligue de démo et comptes ordinaires", () => {
  beforeEach(() => {
    requireCurrentUser.mockReset().mockResolvedValue(PLAYER);
    for (const fn of Object.values(db)) {
      fn.mockReset();
    }
    db.consumeRateLimit.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });
    db.getLeagueCreatorUsername.mockResolvedValue(null);
  });

  it.each(["moussa_23", "demo"])(
    "refuse avec « demo-league » une ligue créée par le compte de démo %s",
    async (creator) => {
      db.getLeagueCreatorUsername.mockResolvedValue(creator);

      const state = await joinLeagueAction({ code: "" }, formDataWithCode("abc234"));

      expect(state).toEqual({ code: "abc234", error: "demo-league" });
      expect(db.getLeagueCreatorUsername).toHaveBeenCalledWith(expect.anything(), "abc234");
      expect(db.joinLeague).not.toHaveBeenCalled();
    },
  );

  it("compte l'essai avant de refuser la ligue de démo", async () => {
    const calls: string[] = [];
    db.consumeRateLimit.mockImplementation(() => {
      calls.push("consumeRateLimit");
      return Promise.resolve({ allowed: true, retryAfterSeconds: 0 });
    });
    db.getLeagueCreatorUsername.mockImplementation(() => {
      calls.push("getLeagueCreatorUsername");
      return Promise.resolve("moussa_23");
    });

    const state = await joinLeagueAction({ code: "" }, formDataWithCode("abc234"));

    expect(calls).toEqual(["consumeRateLimit", "getLeagueCreatorUsername"]);
    expect(state.error).toBe("demo-league");
  });

  it("ne cherche pas le créateur quand la limite est atteinte", async () => {
    db.consumeRateLimit.mockResolvedValue({ allowed: false, retryAfterSeconds: 240 });

    const state = await joinLeagueAction({ code: "" }, formDataWithCode("abc234"));

    expect(state.tooManyAttemptsMessage).toEqual(expect.any(String));
    expect(db.getLeagueCreatorUsername).not.toHaveBeenCalled();
  });

  it.each(["joueur_1", "demo_fan", "moussa_234"])(
    "laisse rejoindre une ligue créée par le compte ordinaire %s",
    async (creator) => {
      db.getLeagueCreatorUsername.mockResolvedValue(creator);
      db.joinLeague.mockResolvedValue({ ok: true, leagueId: "league-1" });

      await expect(joinLeagueAction({ code: "" }, formDataWithCode("abc234"))).rejects.toThrow(
        "redirect:/ligues/league-1",
      );
    },
  );

  it("laisse rejoindre une ligue dont le créateur a supprimé son compte", async () => {
    db.joinLeague.mockResolvedValue({ ok: true, leagueId: "league-1" });

    await expect(joinLeagueAction({ code: "" }, formDataWithCode("abc234"))).rejects.toThrow(
      "redirect:/ligues/league-1",
    );
  });

  it("laisse un compte ordinaire créer une ligue", async () => {
    db.createLeague.mockResolvedValue({ id: "league-9", inviteCode: "ABC234" });

    await expect(createLeagueAction({ name: "" }, formDataWithName("Les Dunkers"))).rejects.toThrow(
      "redirect:/ligues/league-9",
    );
    expect(db.createLeague).toHaveBeenCalledWith(expect.anything(), "user-1", {
      name: "Les Dunkers",
    });
  });
});
