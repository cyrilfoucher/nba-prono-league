import type { consumeRateLimit, createLeague, getLeagueInvitation, joinLeague } from "@repo/db";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { CurrentUser } from "../accounts/session";
import { DEMO_RESTRICTION_MESSAGES } from "../demo/accounts";
import {
  createLeagueAction,
  findLeagueToJoinAction,
  joinLeagueAction,
  type JoinLeagueState,
} from "./actions";

const db = vi.hoisted(() => ({
  consumeRateLimit: vi.fn<typeof consumeRateLimit>(),
  createLeague: vi.fn<typeof createLeague>(),
  joinLeague: vi.fn<typeof joinLeague>(),
  getLeagueInvitation: vi.fn<typeof getLeagueInvitation>(),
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

const EMPTY_STATE: JoinLeagueState = { creatorUsername: "", code: "" };
const INVITATION = {
  id: "league-1",
  name: "Les Dunkers",
  memberCount: 3,
  creatorName: "Lebron_Fan",
};
// Saisie telle qu'envoyée par le formulaire, puis telle que validée par joinLeagueSchema.
const RAW_FIELDS = { creatorUsername: " Lebron_Fan ", code: " abc 234 " };
const TRIMMED_FIELDS = { creatorUsername: "Lebron_Fan", code: "abc 234" };
const PARSED_INPUT = { creatorUsername: "lebron_fan", code: "ABC234" };

function formDataWith(fields: { creatorUsername: string; code: string }): FormData {
  const formData = new FormData();
  formData.set("creatorUsername", fields.creatorUsername);
  formData.set("code", fields.code);
  return formData;
}

function allowAttempt() {
  db.consumeRateLimit.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });
}

function resetMocks(user: CurrentUser) {
  requireCurrentUser.mockReset().mockResolvedValue(user);
  for (const fn of Object.values(db)) {
    fn.mockReset();
  }
}

const JOIN_ACTIONS = [
  ["findLeagueToJoinAction", findLeagueToJoinAction],
  ["joinLeagueAction", joinLeagueAction],
] as const;

describe.each(JOIN_ACTIONS)("étapes communes de %s", (_name, action) => {
  beforeEach(() => {
    resetMocks(PLAYER);
  });

  it("revient sur la page d'invitation après la connexion quand les deux champs sont saisis", async () => {
    allowAttempt();
    db.getLeagueInvitation.mockResolvedValue(null);
    db.joinLeague.mockResolvedValue({ ok: false, error: "league-not-found" });

    await action(EMPTY_STATE, formDataWith(RAW_FIELDS));

    expect(requireCurrentUser).toHaveBeenCalledWith("/ligues/invitation/Lebron_Fan/abc%20234");
  });

  it("revient sur le formulaire après la connexion quand un champ manque", async () => {
    await action(EMPTY_STATE, formDataWith({ creatorUsername: "", code: "abc234" }));

    expect(requireCurrentUser).toHaveBeenCalledWith("/ligues/rejoindre");
  });

  it("renvoie les erreurs par champ sans compter d'essai", async () => {
    const state = await action(EMPTY_STATE, formDataWith({ creatorUsername: " ", code: "ab" }));

    expect(state).toEqual({
      creatorUsername: "",
      code: "ab",
      creatorUsernameError: "Le pseudo du créateur est requis",
      codeError: "Le code fait 6 caractères",
    });
    expect(db.consumeRateLimit).not.toHaveBeenCalled();
    expect(db.getLeagueInvitation).not.toHaveBeenCalled();
    expect(db.joinLeague).not.toHaveBeenCalled();
  });

  it("renvoie le message et ne cherche pas la ligue quand la limite est atteinte", async () => {
    db.consumeRateLimit.mockResolvedValue({ allowed: false, retryAfterSeconds: 240 });

    const state = await action(EMPTY_STATE, formDataWith(RAW_FIELDS));

    expect(state).toEqual({
      ...TRIMMED_FIELDS,
      tooManyAttemptsMessage: "Trop de tentatives. Nouvel essai possible dans 4 minutes.",
    });
    expect(db.getLeagueInvitation).not.toHaveBeenCalled();
    expect(db.joinLeague).not.toHaveBeenCalled();
  });

  it.each(["moussa_23", "Demo"])(
    "refuse avec « demo-league » une ligue créée par le compte de démo %s, après le compteur",
    async (creatorUsername) => {
      allowAttempt();

      const state = await action(EMPTY_STATE, formDataWith({ creatorUsername, code: "abc234" }));

      expect(state).toEqual({ creatorUsername, code: "abc234", error: "demo-league" });
      expect(db.consumeRateLimit).toHaveBeenCalledOnce();
      expect(db.getLeagueInvitation).not.toHaveBeenCalled();
      expect(db.joinLeague).not.toHaveBeenCalled();
    },
  );
});

describe("findLeagueToJoinAction", () => {
  beforeEach(() => {
    resetMocks(PLAYER);
    allowAttempt();
  });

  it("mène à la page de confirmation, avec le pseudo et le code validés", async () => {
    db.getLeagueInvitation.mockResolvedValue(INVITATION);

    await expect(findLeagueToJoinAction(EMPTY_STATE, formDataWith(RAW_FIELDS))).rejects.toThrow(
      "redirect:/ligues/invitation/lebron_fan/ABC234",
    );
    expect(db.getLeagueInvitation).toHaveBeenCalledWith(expect.anything(), PARSED_INPUT);
    expect(db.joinLeague).not.toHaveBeenCalled();
  });

  it("signale une ligue introuvable", async () => {
    db.getLeagueInvitation.mockResolvedValue(null);

    const state = await findLeagueToJoinAction(EMPTY_STATE, formDataWith(RAW_FIELDS));

    expect(state).toEqual({ ...TRIMMED_FIELDS, error: "league-not-found" });
  });

  it("compte l'essai avant de chercher la ligue", async () => {
    const calls: string[] = [];
    db.consumeRateLimit.mockImplementation(() => {
      calls.push("consumeRateLimit");
      return Promise.resolve({ allowed: true, retryAfterSeconds: 0 });
    });
    db.getLeagueInvitation.mockImplementation(() => {
      calls.push("getLeagueInvitation");
      return Promise.resolve(null);
    });

    await findLeagueToJoinAction(EMPTY_STATE, formDataWith(RAW_FIELDS));

    expect(calls).toEqual(["consumeRateLimit", "getLeagueInvitation"]);
  });
});

describe("joinLeagueAction", () => {
  beforeEach(() => {
    resetMocks(PLAYER);
    allowAttempt();
  });

  it("rejoint la ligue avec le pseudo et le code validés", async () => {
    db.joinLeague.mockResolvedValue({ ok: true, leagueId: "league-1" });

    await expect(joinLeagueAction(EMPTY_STATE, formDataWith(RAW_FIELDS))).rejects.toThrow(
      "redirect:/ligues/league-1",
    );
    expect(db.joinLeague).toHaveBeenCalledWith(expect.anything(), "user-1", PARSED_INPUT);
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

    const state = await joinLeagueAction(EMPTY_STATE, formDataWith(RAW_FIELDS));

    expect(calls).toEqual(["consumeRateLimit", "joinLeague"]);
    expect(state).toEqual({ ...TRIMMED_FIELDS, error: "league-not-found" });
  });

  it("donne l'id de la ligue quand le joueur en est déjà membre", async () => {
    db.joinLeague.mockResolvedValue({ ok: false, error: "already-member" });
    db.getLeagueInvitation.mockResolvedValue(INVITATION);

    const state = await joinLeagueAction(EMPTY_STATE, formDataWith(RAW_FIELDS));

    expect(state).toEqual({
      ...TRIMMED_FIELDS,
      error: "already-member",
      memberLeagueId: "league-1",
    });
    expect(db.getLeagueInvitation).toHaveBeenCalledWith(expect.anything(), PARSED_INPUT);
  });

  it("signale une ligue complète", async () => {
    db.joinLeague.mockResolvedValue({ ok: false, error: "league-full" });

    const state = await joinLeagueAction(EMPTY_STATE, formDataWith(RAW_FIELDS));

    expect(state).toEqual({ ...TRIMMED_FIELDS, error: "league-full" });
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
  expect(db.joinLeague).not.toHaveBeenCalled();
  expect(db.getLeagueInvitation).not.toHaveBeenCalled();
}

describe("refus au compte de démo", () => {
  beforeEach(() => {
    resetMocks(DEMO_USER);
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

  it.each(JOIN_ACTIONS)(
    "refuse %s sans accès à la base, pas même au compteur",
    async (_name, action) => {
      const state = await action(EMPTY_STATE, formDataWith(RAW_FIELDS));

      expect(state).toEqual({
        ...TRIMMED_FIELDS,
        formError: DEMO_RESTRICTION_MESSAGES.joinLeague,
      });
      expectNoDatabaseAccess();
    },
  );

  it.each(JOIN_ACTIONS)("refuse %s avant de valider la saisie", async (_name, action) => {
    const state = await action(EMPTY_STATE, formDataWith({ creatorUsername: "", code: "ab" }));

    expect(state).toEqual({
      creatorUsername: "",
      code: "ab",
      formError: DEMO_RESTRICTION_MESSAGES.joinLeague,
    });
    expectNoDatabaseAccess();
  });
});

describe("comptes ordinaires", () => {
  beforeEach(() => {
    resetMocks(PLAYER);
    allowAttempt();
  });

  it.each(["joueur_1", "demo_fan", "moussa_234"])(
    "laisse rejoindre une ligue créée par le compte ordinaire %s",
    async (creatorUsername) => {
      db.joinLeague.mockResolvedValue({ ok: true, leagueId: "league-1" });

      await expect(
        joinLeagueAction(EMPTY_STATE, formDataWith({ creatorUsername, code: "abc234" })),
      ).rejects.toThrow("redirect:/ligues/league-1");
    },
  );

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
