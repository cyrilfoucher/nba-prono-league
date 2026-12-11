import { APIError } from "better-auth/api";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { POST } from "./route";

interface SignInUsernameCall {
  body: { username: string; password: string };
  headers: Headers;
  returnHeaders: true;
}

const mocks = vi.hoisted(() => ({
  signInUsername: vi.fn<(call: SignInUsernameCall) => Promise<unknown>>(),
  deleteCookie: vi.fn<(options: { name: string }) => void>(),
}));

// Évite de charger Better Auth et Prisma : seule la connexion par pseudo est simulée. Le vrai
// sign-in.ts est gardé, pour vérifier les mêmes messages et logs que le site.
vi.mock("../../../accounts/auth", () => ({
  auth: {
    api: { signInUsername: mocks.signInUsername },
    $context: Promise.resolve({
      authCookies: { sessionToken: { name: "better-auth.session_token", attributes: {} } },
    }),
  },
}));
vi.mock("next/headers", () => ({
  cookies: () => Promise.resolve({ delete: mocks.deleteCookie }),
}));

// Valeur repérable : elle ne doit apparaître dans aucune réponse ni aucun log.
const DEMO_PASSWORD = "MDP-DEMO-REPERABLE-7f3a9c";
const DEVICE_ID = "0b6f3c2e-8d4a-4f1b-9c7e-2a5d8e1f4b3c";
const SIGNED_TOKEN = "jeton-de-session.signature";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const DEMO_UNAVAILABLE = "La démo n'est pas disponible pour le moment.";

function request(headers: Record<string, string> = {}): Request {
  return new Request("http://localhost/api/mobile/demo", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: "{}",
  });
}

function spyOnConsoleError() {
  return vi.spyOn(console, "error").mockImplementation(() => undefined);
}

function lastCall(): SignInUsernameCall {
  const call = mocks.signInUsername.mock.lastCall?.[0];
  if (call === undefined) {
    throw new Error("signInUsername n'a pas été appelée");
  }
  return call;
}

describe("POST /api/mobile/demo", () => {
  let consoleError: ReturnType<typeof spyOnConsoleError>;

  beforeEach(() => {
    vi.stubEnv("DEMO_PASSWORD", DEMO_PASSWORD);
    mocks.signInUsername.mockReset().mockResolvedValue({
      headers: new Headers({ "set-auth-token": SIGNED_TOKEN }),
      response: {},
    });
    mocks.deleteCookie.mockReset();
    consoleError = spyOnConsoleError();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("connecte le compte de démo avec le mot de passe du serveur et renvoie son jeton", async () => {
    const response = await POST(request({ "x-device-id": DEVICE_ID }));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ token: SIGNED_TOKEN, deviceId: DEVICE_ID });
    expect(lastCall().body).toEqual({ username: "Demo", password: DEMO_PASSWORD });
    expect(lastCall().headers.get("x-device-id")).toBe(DEVICE_ID);
    expect(mocks.deleteCookie).toHaveBeenCalledOnce();
  });

  it("génère un id d'appareil absent et le compte dès cet essai", async () => {
    const response = await POST(request());

    const deviceId = lastCall().headers.get("x-device-id");
    expect(deviceId).toMatch(UUID);
    expect(await response.json()).toEqual({ token: SIGNED_TOKEN, deviceId });
  });

  it.each([
    ["absente", undefined],
    ["vide", ""],
  ])(
    "répond 503 « démo indisponible » sans tenter de connexion quand DEMO_PASSWORD est %s",
    async (_description, value) => {
      vi.stubEnv("DEMO_PASSWORD", value);

      const response = await POST(request({ "x-device-id": DEVICE_ID }));

      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({ error: DEMO_UNAVAILABLE, deviceId: DEVICE_ID });
      expect(mocks.signInUsername).not.toHaveBeenCalled();
      expect(consoleError).toHaveBeenCalledExactlyOnceWith(
        "Variable d'environnement manquante : DEMO_PASSWORD",
      );
    },
  );

  it("répond 429 avec le message du limiteur quand la limite est atteinte", async () => {
    mocks.signInUsername.mockRejectedValue(
      new APIError("TOO_MANY_REQUESTS", {
        code: "TOO_MANY_ATTEMPTS",
        message: "Trop de tentatives. Nouvel essai possible dans 4 minutes.",
      }),
    );

    const response = await POST(request({ "x-device-id": DEVICE_ID }));

    expect(response.status).toBe(429);
    expect(await response.json()).toEqual({
      error: "Trop de tentatives. Nouvel essai possible dans 4 minutes.",
      deviceId: DEVICE_ID,
    });
    expect(mocks.deleteCookie).not.toHaveBeenCalled();
  });

  it("répond 503 et journalise le statut et le code quand le mot de passe est refusé", async () => {
    mocks.signInUsername.mockRejectedValue(
      new APIError("UNAUTHORIZED", { code: "INVALID_USERNAME_OR_PASSWORD" }),
    );

    const response = await POST(request());

    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ error: DEMO_UNAVAILABLE });
    expect(consoleError).toHaveBeenCalledExactlyOnceWith(
      "Échec de la connexion au compte de démo",
      "UNAUTHORIZED",
      "INVALID_USERNAME_OR_PASSWORD",
    );
  });

  it("ne met le mot de passe ni dans la réponse ni dans les logs", async () => {
    // Erreur dont le message cite le mot de passe : seuls le statut et le code sont journalisés.
    mocks.signInUsername.mockRejectedValue(
      new APIError("BAD_REQUEST", {
        code: "INVALID_PASSWORD",
        message: `refusé : ${DEMO_PASSWORD}`,
      }),
    );

    const response = await POST(request());

    expect(await response.text()).not.toContain(DEMO_PASSWORD);
    expect(JSON.stringify(consoleError.mock.calls)).not.toContain(DEMO_PASSWORD);
  });

  it("ne renvoie pas le mot de passe dans une connexion réussie", async () => {
    const response = await POST(request());

    expect(await response.text()).not.toContain(DEMO_PASSWORD);
  });

  it("répond 415 sans le type JSON, sans tenter de connexion", async () => {
    const response = await POST(request({ "content-type": "text/plain" }));

    expect(response.status).toBe(415);
    expect(mocks.signInUsername).not.toHaveBeenCalled();
  });
});
