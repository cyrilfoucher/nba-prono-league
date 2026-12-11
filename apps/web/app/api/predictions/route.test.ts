import type { savePrediction } from "@repo/db";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { getCurrentUser } from "../../accounts/session";
import { POST } from "./route";

const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn<typeof getCurrentUser>(),
  savePrediction: vi.fn<typeof savePrediction>(),
}));

// La fabrique remplace tout le module : le vrai client Prisma n'est jamais chargé.
vi.mock("@repo/db", () => ({ prisma: {}, savePrediction: mocks.savePrediction }));
// Évite de charger Better Auth : la lecture par cookie ou par jeton est testée dans
// accounts/session.test.ts ; ici, la session est choisie par chaque test.
vi.mock("../../accounts/session", () => ({ getCurrentUser: mocks.getCurrentUser }));

const PLAYER = { id: "user-1", displayName: "Joueur_1", isDemo: false };
const DEMO = { id: "demo-user-id", displayName: "Demo", isDemo: true };
// Identifiant d'un vrai match de BALLDONTLIE (fixture games-2026-11-22.json de core).
const GAME_ID = 21_718_162;

function request(body: unknown, contentType = "application/json"): Request {
  return new Request("http://localhost/api/predictions", {
    method: "POST",
    headers: { "content-type": contentType },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

beforeEach(() => {
  mocks.getCurrentUser.mockReset().mockResolvedValue(PLAYER);
  mocks.savePrediction.mockReset().mockResolvedValue({ ok: true });
});

describe("POST /api/predictions", () => {
  it("enregistre le prono du joueur connecté", async () => {
    const response = await POST(request({ gameId: GAME_ID, pick: "home" }));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ gameId: GAME_ID, pick: "home" });
    expect(mocks.savePrediction).toHaveBeenCalledExactlyOnceWith({}, "user-1", GAME_ID, "home");
  });

  it("laisse le compte de démo pronostiquer", async () => {
    mocks.getCurrentUser.mockResolvedValue(DEMO);

    const response = await POST(request({ gameId: GAME_ID, pick: "visitor" }));

    expect(response.status).toBe(200);
    expect(mocks.savePrediction).toHaveBeenCalledWith({}, "demo-user-id", GAME_ID, "visitor");
  });

  it("répond 401 sans session, avant de lire le corps", async () => {
    mocks.getCurrentUser.mockResolvedValue(null);

    const response = await POST(request("{pas du json"));

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "Connexion requise." });
    expect(mocks.savePrediction).not.toHaveBeenCalled();
  });

  it("répond 415 si le corps n'est pas annoncé comme du JSON (formulaire d'un autre site)", async () => {
    const response = await POST(request(`gameId=${String(GAME_ID)}&pick=home`, "text/plain"));

    expect(response.status).toBe(415);
    expect(mocks.savePrediction).not.toHaveBeenCalled();
  });

  it("répond 413 pour un corps trop gros", async () => {
    const response = await POST(
      request({ gameId: GAME_ID, pick: "home", extra: "a".repeat(2_000) }),
    );

    expect(response.status).toBe(413);
    expect(mocks.savePrediction).not.toHaveBeenCalled();
  });

  it.each([
    ["un JSON illisible", "{pas du json", "Le corps de la requête n'est pas un JSON valide."],
    [
      "un vainqueur inconnu",
      { gameId: GAME_ID, pick: "draw" },
      "Le vainqueur choisi doit être l'équipe à domicile ou à l'extérieur.",
    ],
    [
      "un identifiant de match décimal",
      { gameId: 1.5, pick: "home" },
      "L'identifiant d'un match doit être un entier de 32 bits.",
    ],
    [
      "un identifiant de match négatif",
      { gameId: -1, pick: "home" },
      "L'identifiant d'un match doit être positif.",
    ],
    [
      "un identifiant de match trop grand pour la base",
      { gameId: 2_147_483_648, pick: "home" },
      "L'identifiant d'un match doit être un entier de 32 bits.",
    ],
  ])("répond 400 pour %s avec le premier message", async (_description, body, message) => {
    const response = await POST(request(body));

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: message });
    expect(mocks.savePrediction).not.toHaveBeenCalled();
  });

  it("répond 404 pour un match inconnu", async () => {
    mocks.savePrediction.mockResolvedValue({ ok: false, error: "game-not-found" });

    const response = await POST(request({ gameId: GAME_ID, pick: "home" }));

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "Match introuvable." });
  });

  it("répond 409 pour un match déjà commencé", async () => {
    mocks.savePrediction.mockResolvedValue({ ok: false, error: "prediction-locked" });

    const response = await POST(request({ gameId: GAME_ID, pick: "home" }));

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: "Pronostics fermés pour ce match." });
  });

  it("répond 500 et journalise si la base est indisponible", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.savePrediction.mockRejectedValue(new Error("connexion refusée"));

    const response = await POST(request({ gameId: GAME_ID, pick: "home" }));

    expect(response.status).toBe(500);
    expect(consoleError).toHaveBeenCalledOnce();
    consoleError.mockRestore();
  });
});
