import type { createBet, joinBet, leaveBet } from "@repo/db";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { CurrentUser } from "../accounts/session";
import { DEMO_RESTRICTION_MESSAGES } from "../demo/accounts";
import { createBetAction, joinBetAction, leaveBetAction, type CreateBetState } from "./bet-actions";

const db = vi.hoisted(() => ({
  createBet: vi.fn<typeof createBet>(),
  joinBet: vi.fn<typeof joinBet>(),
  leaveBet: vi.fn<typeof leaveBet>(),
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

const revalidatePath = vi.hoisted(() => vi.fn<(path: string) => void>());
vi.mock("next/cache", () => ({ revalidatePath }));

// Vendredi 4 décembre 2026, 11 h à Paris.
const NOW = new Date("2026-12-04T10:00:00.000Z");
const TODAY = "2026-12-04";

const EMPTY_STATE: CreateBetState = { stake: "", startDay: "", endDay: "" };

interface BetForm {
  leagueId?: string;
  stake?: string;
  startDay?: string;
  endDay?: string;
}

function betFormData({
  leagueId = "league-1",
  stake = "Le perdant paie les croissants",
  startDay = "2026-12-07",
  endDay = "2026-12-13",
}: BetForm = {}): FormData {
  const formData = new FormData();
  formData.set("leagueId", leagueId);
  formData.set("stake", stake);
  formData.set("startDay", startDay);
  formData.set("endDay", endDay);
  return formData;
}

function betIdFormData(betId: string): FormData {
  const formData = new FormData();
  formData.set("betId", betId);
  return formData;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  requireCurrentUser.mockReset().mockResolvedValue(PLAYER);
  for (const fn of Object.values(db)) {
    fn.mockReset();
  }
  revalidatePath.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("createBetAction", () => {
  it("lance le pari et redirige vers la page de la ligue", async () => {
    db.createBet.mockResolvedValue({ ok: true, betId: "bet-1" });

    await expect(createBetAction(EMPTY_STATE, betFormData())).rejects.toThrow(
      "redirect:/ligues/league-1",
    );
    expect(requireCurrentUser).toHaveBeenCalledExactlyOnceWith("/ligues/league-1");
    expect(db.createBet).toHaveBeenCalledExactlyOnceWith(
      expect.anything(),
      "league-1",
      "user-1",
      { stake: "Le perdant paie les croissants", startDay: "2026-12-07", endDay: "2026-12-13" },
      TODAY,
    );
  });

  it("encode l'id de la ligue dans l'adresse de redirection", async () => {
    db.createBet.mockResolvedValue({ ok: true, betId: "bet-1" });

    await expect(createBetAction(EMPTY_STATE, betFormData({ leagueId: "a/b c" }))).rejects.toThrow(
      "redirect:/ligues/a%2Fb%20c",
    );
  });

  it("refuse le compte de démo sans appeler createBet", async () => {
    requireCurrentUser.mockResolvedValue(DEMO_USER);

    const state = await createBetAction(EMPTY_STATE, betFormData());

    expect(state).toEqual({
      stake: "Le perdant paie les croissants",
      startDay: "2026-12-07",
      endDay: "2026-12-13",
      formError: DEMO_RESTRICTION_MESSAGES.createBet,
    });
    expect(db.createBet).not.toHaveBeenCalled();
  });

  it("refuse le compte de démo avant même de valider la saisie", async () => {
    requireCurrentUser.mockResolvedValue(DEMO_USER);

    const state = await createBetAction(EMPTY_STATE, betFormData({ stake: "ab" }));

    expect(state.formError).toBe(DEMO_RESTRICTION_MESSAGES.createBet);
    expect(state.fieldErrors).toBeUndefined();
    expect(db.createBet).not.toHaveBeenCalled();
  });

  it("renvoie l'erreur de l'enjeu trop court en gardant la saisie", async () => {
    const state = await createBetAction(EMPTY_STATE, betFormData({ stake: "ab" }));

    expect(state).toEqual({
      stake: "ab",
      startDay: "2026-12-07",
      endDay: "2026-12-13",
      fieldErrors: { stake: "Un minimum de 3 caractères est requis" },
    });
    expect(db.createBet).not.toHaveBeenCalled();
  });

  it("renvoie l'erreur d'un enjeu trop long", async () => {
    const state = await createBetAction(EMPTY_STATE, betFormData({ stake: "a".repeat(81) }));

    expect(state.fieldErrors).toEqual({ stake: "Un maximum de 80 caractères est autorisé" });
  });

  it("renvoie l'erreur d'un jour de début invalide", async () => {
    const state = await createBetAction(EMPTY_STATE, betFormData({ startDay: "2026-02-31" }));

    expect(state.fieldErrors).toEqual({ startDay: "Date invalide" });
    expect(db.createBet).not.toHaveBeenCalled();
  });

  it("renvoie l'erreur d'un jour de fin absent", async () => {
    const formData = betFormData();
    formData.delete("endDay");

    const state = await createBetAction(EMPTY_STATE, formData);

    expect(state.endDay).toBe("");
    expect(state.fieldErrors).toEqual({ endDay: "Date invalide" });
  });

  it("renvoie l'erreur d'une fin avant le début", async () => {
    const state = await createBetAction(
      EMPTY_STATE,
      betFormData({ startDay: "2026-12-10", endDay: "2026-12-09" }),
    );

    expect(state.fieldErrors).toEqual({
      endDay: "La date de fin doit être le jour du début ou plus tard",
    });
  });

  it("renvoie l'erreur d'un pari de plus de 31 jours", async () => {
    const state = await createBetAction(
      EMPTY_STATE,
      betFormData({ startDay: "2026-12-07", endDay: "2027-01-07" }),
    );

    expect(state.fieldErrors).toEqual({ endDay: "Un pari dure 31 jours au plus" });
  });

  it("renvoie une erreur par champ quand plusieurs champs sont faux", async () => {
    const state = await createBetAction(
      EMPTY_STATE,
      betFormData({ stake: "", startDay: "demain", endDay: "" }),
    );

    expect(state.fieldErrors).toEqual({
      stake: "Un minimum de 3 caractères est requis",
      startDay: "Date invalide",
      endDay: "Date invalide",
    });
  });

  it("refuse un pari qui commence aujourd'hui", async () => {
    const state = await createBetAction(
      EMPTY_STATE,
      betFormData({ startDay: TODAY, endDay: "2026-12-10" }),
    );

    expect(state.fieldErrors).toEqual({ startDay: "Un pari commence au plus tôt demain." });
    expect(db.createBet).not.toHaveBeenCalled();
  });

  it("refuse un pari qui commence dans le passé", async () => {
    const state = await createBetAction(
      EMPTY_STATE,
      betFormData({ startDay: "2026-12-01", endDay: "2026-12-10" }),
    );

    expect(state.fieldErrors).toEqual({ startDay: "Un pari commence au plus tôt demain." });
  });

  it("calcule aujourd'hui à l'heure de Paris, pas en UTC", async () => {
    // 23 h 30 UTC le 4 décembre : il est déjà 0 h 30 le 5 décembre à Paris.
    vi.setSystemTime(new Date("2026-12-04T23:30:00.000Z"));

    const state = await createBetAction(
      EMPTY_STATE,
      betFormData({ startDay: "2026-12-05", endDay: "2026-12-10" }),
    );

    expect(state.fieldErrors).toEqual({ startDay: "Un pari commence au plus tôt demain." });
    expect(db.createBet).not.toHaveBeenCalled();
  });

  it("accepte un pari qui commence demain", async () => {
    db.createBet.mockResolvedValue({ ok: true, betId: "bet-1" });

    await expect(
      createBetAction(EMPTY_STATE, betFormData({ startDay: "2026-12-05", endDay: "2026-12-05" })),
    ).rejects.toThrow("redirect:/ligues/league-1");
  });

  it.each([
    ["start-not-allowed", "Un pari commence au plus tôt demain."],
    ["league-not-found", "Cette ligue est introuvable."],
    ["not-creator", "Seul le créateur de la ligue peut lancer un pari."],
    ["bet-already-open", "Un pari est déjà à venir ou en cours dans cette ligue."],
  ] as const)("traduit l'erreur %s de createBet", async (error, message) => {
    db.createBet.mockResolvedValue({ ok: false, error });

    const state = await createBetAction(EMPTY_STATE, betFormData());

    expect(state).toEqual({
      stake: "Le perdant paie les croissants",
      startDay: "2026-12-07",
      endDay: "2026-12-13",
      formError: message,
    });
  });
});

const ACCESS_ERRORS = [
  ["bet-not-found", "Ce pari est introuvable."],
  ["not-member", "Ce pari est introuvable."],
  ["bet-not-open", "Ce pari a commencé : les inscriptions sont fermées."],
] as const;

describe("joinBetAction", () => {
  it("inscrit le joueur et rafraîchit la page de la ligue", async () => {
    db.joinBet.mockResolvedValue({ ok: true, leagueId: "league-1" });

    const state = await joinBetAction({}, betIdFormData("bet-1"));

    expect(state).toEqual({});
    expect(db.joinBet).toHaveBeenCalledExactlyOnceWith(expect.anything(), "bet-1", "user-1", TODAY);
    expect(revalidatePath).toHaveBeenCalledExactlyOnceWith("/ligues/league-1");
  });

  it("accepte le compte de démo", async () => {
    requireCurrentUser.mockResolvedValue(DEMO_USER);
    db.joinBet.mockResolvedValue({ ok: true, leagueId: "league-1" });

    const state = await joinBetAction({}, betIdFormData("bet-1"));

    expect(state).toEqual({});
    expect(db.joinBet).toHaveBeenCalledWith(expect.anything(), "bet-1", "demo-user-id", TODAY);
  });

  it.each([
    ...ACCESS_ERRORS,
    ["already-participant", "Inscription déjà faite à ce pari."],
  ] as const)("traduit l'erreur %s de joinBet", async (error, message) => {
    db.joinBet.mockResolvedValue({ ok: false, error });

    const state = await joinBetAction({}, betIdFormData("bet-1"));

    expect(state).toEqual({ error: message });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("répond à un non-membre exactement comme pour un pari inexistant", async () => {
    db.joinBet.mockResolvedValueOnce({ ok: false, error: "not-member" });
    const notMember = await joinBetAction({}, betIdFormData("bet-1"));
    db.joinBet.mockResolvedValueOnce({ ok: false, error: "bet-not-found" });
    const notFound = await joinBetAction({}, betIdFormData("bet-404"));

    expect(notMember).toStrictEqual(notFound);
  });
});

describe("leaveBetAction", () => {
  it("retire le joueur et rafraîchit la page de la ligue", async () => {
    db.leaveBet.mockResolvedValue({ ok: true, leagueId: "league-1" });

    const state = await leaveBetAction({}, betIdFormData("bet-1"));

    expect(state).toEqual({});
    expect(db.leaveBet).toHaveBeenCalledExactlyOnceWith(
      expect.anything(),
      "bet-1",
      "user-1",
      TODAY,
    );
    expect(revalidatePath).toHaveBeenCalledExactlyOnceWith("/ligues/league-1");
  });

  it("accepte le compte de démo", async () => {
    requireCurrentUser.mockResolvedValue(DEMO_USER);
    db.leaveBet.mockResolvedValue({ ok: true, leagueId: "league-1" });

    const state = await leaveBetAction({}, betIdFormData("bet-1"));

    expect(state).toEqual({});
    expect(db.leaveBet).toHaveBeenCalledWith(expect.anything(), "bet-1", "demo-user-id", TODAY);
  });

  it.each([...ACCESS_ERRORS, ["not-participant", "Aucune inscription à ce pari."]] as const)(
    "traduit l'erreur %s de leaveBet",
    async (error, message) => {
      db.leaveBet.mockResolvedValue({ ok: false, error });

      const state = await leaveBetAction({}, betIdFormData("bet-1"));

      expect(state).toEqual({ error: message });
      expect(revalidatePath).not.toHaveBeenCalled();
    },
  );

  it("répond à un non-membre exactement comme pour un pari inexistant", async () => {
    db.leaveBet.mockResolvedValueOnce({ ok: false, error: "not-member" });
    const notMember = await leaveBetAction({}, betIdFormData("bet-1"));
    db.leaveBet.mockResolvedValueOnce({ ok: false, error: "bet-not-found" });
    const notFound = await leaveBetAction({}, betIdFormData("bet-404"));

    expect(notMember).toStrictEqual(notFound);
  });
});
