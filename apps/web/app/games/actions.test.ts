import type { savePrediction } from "@repo/db";
import type { revalidatePath } from "next/cache";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { requireCurrentUser } from "../accounts/session";
import { savePredictionAction } from "./actions";

const mocks = vi.hoisted(() => ({
  savePrediction: vi.fn<typeof savePrediction>(),
  revalidatePath: vi.fn<typeof revalidatePath>(),
  requireCurrentUser: vi.fn<typeof requireCurrentUser>(),
}));

// Le vrai client Prisma n'est jamais chargé : aucune connexion à Neon.
vi.mock("@repo/db", () => ({ prisma: {}, savePrediction: mocks.savePrediction }));

// Évite de charger Better Auth : le joueur est toujours connecté dans ces tests.
vi.mock("../accounts/session", () => ({ requireCurrentUser: mocks.requireCurrentUser }));

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));

// redirect() de Next lève une exception : on fait de même pour pouvoir la vérifier.
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`redirect:${url}`);
  },
}));

interface Fields {
  gameId?: string;
  pick?: string;
  path?: string;
}

function formDataWith({ gameId = "18447001", pick = "home", path = "/" }: Fields): FormData {
  const formData = new FormData();
  formData.set("gameId", gameId);
  formData.set("pick", pick);
  formData.set("path", path);
  return formData;
}

describe("savePredictionAction", () => {
  beforeEach(() => {
    mocks.savePrediction.mockReset();
    mocks.revalidatePath.mockReset();
    mocks.requireCurrentUser.mockReset();
    mocks.requireCurrentUser.mockResolvedValue({
      id: "user-1",
      displayName: "Joueur_1",
      isDemo: false,
    });
  });

  it.each([
    "",
    "abc",
    "0",
    "-3",
    "1.5",
    "12.0",
    "1e3",
    "0x10",
    " 12",
    "12 ",
    "+12",
    "2147483648",
    "99999999999",
  ])("refuse l'identifiant de match « %s » sans appeler savePrediction", async (gameId) => {
    const state = await savePredictionAction({}, formDataWith({ gameId }));

    expect(state).toEqual({ error: "invalid" });
    expect(mocks.savePrediction).not.toHaveBeenCalled();
  });

  it.each(["", "away", "HOME"])(
    "refuse le choix « %s » sans appeler savePrediction",
    async (pick) => {
      const state = await savePredictionAction({}, formDataWith({ pick }));

      expect(state).toEqual({ error: "invalid" });
      expect(mocks.savePrediction).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["2147483647", 2_147_483_647],
    ["0012", 12],
  ])("accepte l'identifiant de match « %s »", async (gameId, expected) => {
    mocks.savePrediction.mockResolvedValue({ ok: true });

    const state = await savePredictionAction({}, formDataWith({ gameId }));

    expect(state).toEqual({});
    expect(mocks.savePrediction).toHaveBeenCalledWith(
      expect.anything(),
      "user-1",
      expected,
      "home",
    );
  });

  it("refuse un formulaire sans identifiant de match", async () => {
    const formData = formDataWith({});
    formData.delete("gameId");

    const state = await savePredictionAction({}, formData);

    expect(state).toEqual({ error: "invalid" });
    expect(mocks.savePrediction).not.toHaveBeenCalled();
  });

  it("enregistre le pronostic du joueur connecté et rafraîchit la page", async () => {
    mocks.savePrediction.mockResolvedValue({ ok: true });

    const state = await savePredictionAction(
      {},
      formDataWith({ gameId: "18447001", pick: "visitor", path: "/?jour=2026-12-02" }),
    );

    expect(state).toEqual({});
    expect(mocks.savePrediction).toHaveBeenCalledWith(
      expect.anything(),
      "user-1",
      18447001,
      "visitor",
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/");
  });

  it("renvoie « prediction-locked » et rafraîchit la page pour montrer le match fermé", async () => {
    mocks.savePrediction.mockResolvedValue({ ok: false, error: "prediction-locked" });

    const state = await savePredictionAction({}, formDataWith({}));

    expect(state).toEqual({ error: "prediction-locked" });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/");
  });

  it("renvoie « game-not-found » sans rafraîchir la page", async () => {
    mocks.savePrediction.mockResolvedValue({ ok: false, error: "game-not-found" });

    const state = await savePredictionAction({}, formDataWith({}));

    expect(state).toEqual({ error: "game-not-found" });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("ramène un chemin vers un autre site à l'accueil", async () => {
    mocks.savePrediction.mockResolvedValue({ ok: true });

    await savePredictionAction({}, formDataWith({ path: "//exemple.com" }));

    expect(mocks.requireCurrentUser).toHaveBeenCalledWith("/");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/");
  });

  it("garde le jour affiché pour la connexion d'un visiteur", async () => {
    mocks.requireCurrentUser.mockRejectedValue(
      new Error("redirect:/connexion?suivant=%2F%3Fjour%3D2026-12-02"),
    );

    await expect(
      savePredictionAction({}, formDataWith({ path: "/?jour=2026-12-02" })),
    ).rejects.toThrow("redirect:/connexion?suivant=%2F%3Fjour%3D2026-12-02");
    expect(mocks.requireCurrentUser).toHaveBeenCalledWith("/?jour=2026-12-02");
    expect(mocks.savePrediction).not.toHaveBeenCalled();
  });
});
