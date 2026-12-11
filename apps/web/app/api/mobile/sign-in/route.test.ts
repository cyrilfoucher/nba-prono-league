import { APIError } from "better-auth/api";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { signInWithIdentifier } from "../../../accounts/sign-in";
import { POST } from "./route";

const mocks = vi.hoisted(() => ({
  signInWithIdentifier: vi.fn<typeof signInWithIdentifier>(),
  deleteCookie: vi.fn<(options: { name: string }) => void>(),
}));

// Better Auth est remplacé : la connexion elle-même est testée dans accounts/auth.test.ts.
vi.mock("../../../accounts/sign-in", () => ({
  signInWithIdentifier: mocks.signInWithIdentifier,
}));
vi.mock("../../../accounts/auth", () => ({
  auth: {
    $context: Promise.resolve({
      authCookies: { sessionToken: { name: "better-auth.session_token", attributes: {} } },
    }),
  },
}));
vi.mock("next/headers", () => ({
  cookies: () => Promise.resolve({ delete: mocks.deleteCookie }),
}));

const DEVICE_ID = "0b6f3c2e-8d4a-4f1b-9c7e-2a5d8e1f4b3c";
const SIGNED_TOKEN = "jeton-de-session.signature";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function request(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request("http://localhost/api/mobile/sign-in", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

const VALID_BODY = { identifier: "  Joueur_1  ", password: "motdepasse-solide" };

// Headers passés à Better Auth lors du dernier appel.
function forwardedHeaders(): Headers {
  const headers = mocks.signInWithIdentifier.mock.lastCall?.[2];
  if (headers === undefined) {
    throw new Error("signInWithIdentifier n'a pas été appelée");
  }
  return headers;
}

beforeEach(() => {
  mocks.signInWithIdentifier
    .mockReset()
    .mockResolvedValue(new Headers({ "set-auth-token": SIGNED_TOKEN }));
  mocks.deleteCookie.mockReset();
});

describe("POST /api/mobile/sign-in", () => {
  it("connecte le joueur et renvoie le jeton signé et l'id d'appareil reçu", async () => {
    const response = await POST(
      request(VALID_BODY, { "x-device-id": DEVICE_ID, "x-forwarded-for": "203.0.113.7" }),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ token: SIGNED_TOKEN, deviceId: DEVICE_ID });
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(mocks.signInWithIdentifier).toHaveBeenCalledExactlyOnceWith(
      "Joueur_1",
      "motdepasse-solide",
      expect.any(Headers),
    );
    // L'IP et l'id d'appareil arrivent au limiteur de auth.ts.
    expect(forwardedHeaders().get("x-device-id")).toBe(DEVICE_ID);
    expect(forwardedHeaders().get("x-forwarded-for")).toBe("203.0.113.7");
  });

  it.each([
    ["absent", {}],
    ["invalide", { "x-device-id": "pas-un-uuid" }],
  ])(
    "génère un id d'appareil %s, le compte dès cet essai et le renvoie",
    async (_description, headers) => {
      const response = await POST(request(VALID_BODY, headers));

      const deviceId = forwardedHeaders().get("x-device-id");
      expect(deviceId).toMatch(UUID);
      expect(await response.json()).toEqual({ token: SIGNED_TOKEN, deviceId });
    },
  );

  it("retire le cookie de session posé par nextCookies : le jeton n'est que dans le corps", async () => {
    await POST(request(VALID_BODY));

    expect(mocks.deleteCookie).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ name: "better-auth.session_token" }),
    );
  });

  it("répond 401 avec le message neutre pour des identifiants faux, et renvoie l'id d'appareil", async () => {
    mocks.signInWithIdentifier.mockRejectedValue(
      new APIError("UNAUTHORIZED", { code: "INVALID_USERNAME_OR_PASSWORD" }),
    );

    const response = await POST(request(VALID_BODY, { "x-device-id": DEVICE_ID }));

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({
      error: "Identifiant ou mot de passe incorrect.",
      deviceId: DEVICE_ID,
    });
    expect(mocks.deleteCookie).not.toHaveBeenCalled();
  });

  it("répond 429 avec le message du limiteur quand la limite est atteinte", async () => {
    mocks.signInWithIdentifier.mockRejectedValue(
      new APIError("TOO_MANY_REQUESTS", {
        code: "TOO_MANY_ATTEMPTS",
        message: "Trop de tentatives. Nouvel essai possible dans 4 minutes.",
      }),
    );

    const response = await POST(request(VALID_BODY, { "x-device-id": DEVICE_ID }));

    expect(response.status).toBe(429);
    expect(await response.json()).toEqual({
      error: "Trop de tentatives. Nouvel essai possible dans 4 minutes.",
      deviceId: DEVICE_ID,
    });
  });

  it("répond 500 et journalise le statut et le code pour une autre erreur de Better Auth", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.signInWithIdentifier.mockRejectedValue(new APIError("INTERNAL_SERVER_ERROR"));

    const response = await POST(request(VALID_BODY));

    expect(response.status).toBe(500);
    expect(consoleError).toHaveBeenCalledExactlyOnceWith(
      "Échec de la connexion mobile",
      "INTERNAL_SERVER_ERROR",
      undefined,
    );
    consoleError.mockRestore();
  });

  it("répond 500 si Better Auth ne renvoie pas de jeton", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.signInWithIdentifier.mockResolvedValue(new Headers());

    const response = await POST(request(VALID_BODY));

    expect(response.status).toBe(500);
    expect(await response.json()).not.toHaveProperty("token");
    consoleError.mockRestore();
  });

  it("relance une erreur qui ne vient pas de Better Auth", async () => {
    const error = new Error("Base de données indisponible");
    mocks.signInWithIdentifier.mockRejectedValue(error);

    await expect(POST(request(VALID_BODY))).rejects.toBe(error);
  });

  it("répond 415 si le corps n'est pas annoncé comme du JSON, sans tenter de connexion", async () => {
    const response = await POST(
      request("identifier=Joueur_1&password=x", {
        "content-type": "application/x-www-form-urlencoded",
      }),
    );

    expect(response.status).toBe(415);
    expect(mocks.signInWithIdentifier).not.toHaveBeenCalled();
  });

  it("répond 413 pour un corps trop gros, sans tenter de connexion", async () => {
    const response = await POST(request({ ...VALID_BODY, extra: "a".repeat(5_000) }));

    expect(response.status).toBe(413);
    expect(mocks.signInWithIdentifier).not.toHaveBeenCalled();
  });

  it.each([
    ["un JSON illisible", "{pas du json", "Le corps de la requête n'est pas un JSON valide."],
    ["un identifiant absent", { password: "x" }, "L'identifiant est requis."],
    [
      "un mot de passe qui n'est pas un texte",
      { identifier: "Joueur_1", password: 42 },
      "Le mot de passe est requis.",
    ],
    ["un corps qui n'est pas un objet", [], "Identifiant et mot de passe attendus."],
  ])("répond 400 pour %s, sans tenter de connexion", async (_description, body, message) => {
    const response = await POST(request(body));

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: message });
    expect(mocks.signInWithIdentifier).not.toHaveBeenCalled();
  });
});
