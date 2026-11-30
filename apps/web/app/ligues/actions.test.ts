import type { consumeRateLimit, getLeagueByInviteCode, joinLeague } from "@repo/db";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { joinLeagueAction } from "./actions";

const db = vi.hoisted(() => ({
  consumeRateLimit: vi.fn<typeof consumeRateLimit>(),
  joinLeague: vi.fn<typeof joinLeague>(),
  getLeagueByInviteCode: vi.fn<typeof getLeagueByInviteCode>(),
}));

// Le vrai client Prisma n'est jamais chargé : aucune connexion à Neon.
vi.mock("@repo/db", () => ({ prisma: {}, createLeague: vi.fn(), ...db }));

// Évite de charger Better Auth : le joueur est toujours connecté dans ces tests.
vi.mock("../accounts/session", () => ({
  requireCurrentUser: () => Promise.resolve({ id: "user-1", displayName: "Joueur_1" }),
}));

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
    db.consumeRateLimit.mockReset();
    db.joinLeague.mockReset();
    db.getLeagueByInviteCode.mockReset();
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
