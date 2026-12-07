import { beforeEach, describe, expect, it, vi } from "vitest";

import OldInvitationPage from "./page";

const db = vi.hoisted(() => ({
  consumeRateLimit: vi.fn(),
  getLeagueInvitation: vi.fn(),
  joinLeague: vi.fn(),
}));

// Le vrai client Prisma n'est jamais chargé : aucune connexion à Neon.
vi.mock("@repo/db", () => ({ prisma: {}, ...db }));

// redirect() de Next lève une exception : on fait de même pour pouvoir la vérifier.
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`redirect:${url}`);
  },
}));

function renderWithCode(code: string) {
  return OldInvitationPage({ params: Promise.resolve({ code }) });
}

describe("ancien lien d'invitation /ligues/rejoindre/[code]", () => {
  beforeEach(() => {
    for (const fn of Object.values(db)) {
      fn.mockReset();
    }
  });

  it("redirige vers le formulaire avec le code prérempli", async () => {
    await expect(renderWithCode("ABC123")).rejects.toThrow(
      "redirect:/ligues/rejoindre?code=ABC123",
    );
  });

  it("garde un espace du code encodé dans l'adresse", async () => {
    await expect(renderWithCode("3n9%2067p")).rejects.toThrow(
      "redirect:/ligues/rejoindre?code=3n9%2067p",
    );
  });

  it("redirige vers le formulaire vide pour un segment mal encodé", async () => {
    await expect(renderWithCode("%E0")).rejects.toThrow(/^redirect:\/ligues\/rejoindre$/);
  });

  it("ne compte aucun essai et ne cherche aucune ligue", async () => {
    await expect(renderWithCode("ABC123")).rejects.toThrow();

    expect(db.consumeRateLimit).not.toHaveBeenCalled();
    expect(db.getLeagueInvitation).not.toHaveBeenCalled();
    expect(db.joinLeague).not.toHaveBeenCalled();
  });
});
