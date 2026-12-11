import { APIError } from "better-auth/api";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { signInDemo } from "./actions";
import { TOO_MANY_ATTEMPTS_CODE } from "./error-messages";

interface SignInUsernameCall {
  body: { username: string; password: string };
  headers: Headers;
  returnHeaders: true;
}

const mocks = vi.hoisted(() => ({
  requestHeaders: new Headers({ "x-forwarded-for": "203.0.113.7" }),
  signInUsername: vi.fn<(call: SignInUsernameCall) => Promise<unknown>>(),
  ensureDeviceCookie: vi.fn<() => Promise<void>>(),
  // redirect() de Next lève une exception : on fait de même pour pouvoir la vérifier.
  redirect: vi.fn((url: string): never => {
    throw new Error(`redirect:${url}`);
  }),
}));

// Évite de charger Better Auth et Prisma : seule la connexion par pseudo est simulée.
vi.mock("./auth", () => ({ auth: { api: { signInUsername: mocks.signInUsername } } }));

vi.mock("./device-cookie", () => ({ ensureDeviceCookie: mocks.ensureDeviceCookie }));

vi.mock("next/headers", () => ({ headers: () => Promise.resolve(mocks.requestHeaders) }));

vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));

// Valeur repérable : elle ne doit apparaître dans aucun état renvoyé ni aucun log.
const DEMO_PASSWORD = "MDP-DEMO-REPERABLE-7f3a9c";
const DEMO_UNAVAILABLE = { formError: "La démo n'est pas disponible pour le moment." };

function spyOnConsoleError() {
  return vi.spyOn(console, "error").mockImplementation(() => undefined);
}

describe("signInDemo", () => {
  let consoleError: ReturnType<typeof spyOnConsoleError>;

  beforeEach(() => {
    vi.stubEnv("DEMO_PASSWORD", DEMO_PASSWORD);
    mocks.signInUsername.mockReset();
    mocks.ensureDeviceCookie.mockReset().mockResolvedValue();
    mocks.redirect.mockClear();
    consoleError = spyOnConsoleError();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it.each([
    ["absente", undefined],
    ["vide", ""],
  ])(
    "renvoie « démo indisponible » sans tenter de connexion quand DEMO_PASSWORD est %s",
    async (_description, value) => {
      vi.stubEnv("DEMO_PASSWORD", value);

      const state = await signInDemo();

      expect(state).toEqual(DEMO_UNAVAILABLE);
      expect(mocks.signInUsername).not.toHaveBeenCalled();
      expect(mocks.ensureDeviceCookie).not.toHaveBeenCalled();
      expect(consoleError).toHaveBeenCalledExactlyOnceWith(
        "Variable d'environnement manquante : DEMO_PASSWORD",
      );
    },
  );

  it("connecte le compte de démo par son pseudo puis renvoie vers l'accueil", async () => {
    mocks.signInUsername.mockResolvedValue({});

    await expect(signInDemo()).rejects.toThrow("redirect:/");

    expect(mocks.signInUsername).toHaveBeenCalledExactlyOnceWith({
      body: { username: "Demo", password: DEMO_PASSWORD },
      headers: mocks.requestHeaders,
      returnHeaders: true,
    });
    expect(mocks.redirect).toHaveBeenCalledExactlyOnceWith("/");
  });

  it("pose le cookie d'appareil avant la connexion, pour le compteur par appareil", async () => {
    const calls: string[] = [];
    mocks.ensureDeviceCookie.mockImplementation(() => {
      calls.push("ensureDeviceCookie");
      return Promise.resolve();
    });
    mocks.signInUsername.mockImplementation(() => {
      calls.push("signInUsername");
      return Promise.resolve({});
    });

    await expect(signInDemo()).rejects.toThrow("redirect:/");

    expect(calls).toEqual(["ensureDeviceCookie", "signInUsername"]);
  });

  it("renvoie le message du limiteur quand la limite est atteinte", async () => {
    mocks.signInUsername.mockRejectedValue(
      new APIError("TOO_MANY_REQUESTS", {
        code: TOO_MANY_ATTEMPTS_CODE,
        message: "Trop de tentatives. Nouvel essai possible dans 4 minutes.",
      }),
    );

    const state = await signInDemo();

    expect(state).toEqual({
      formError: "Trop de tentatives. Nouvel essai possible dans 4 minutes.",
    });
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it.each([
    [
      "mot de passe refusé (démo pas encore créée ou DEMO_PASSWORD changé)",
      new APIError("UNAUTHORIZED", {
        code: "INVALID_USERNAME_OR_PASSWORD",
        message: "Invalid username or password",
      }),
      ["UNAUTHORIZED", "INVALID_USERNAME_OR_PASSWORD"],
    ],
    [
      "autre erreur de Better Auth, sans code",
      new APIError("INTERNAL_SERVER_ERROR"),
      ["INTERNAL_SERVER_ERROR", undefined],
    ],
  ])(
    "renvoie « démo indisponible » et journalise le statut et le code : %s",
    async (_description, error, [status, code]) => {
      mocks.signInUsername.mockRejectedValue(error);

      const state = await signInDemo();

      expect(state).toEqual(DEMO_UNAVAILABLE);
      expect(mocks.redirect).not.toHaveBeenCalled();
      expect(consoleError).toHaveBeenCalledExactlyOnceWith(
        "Échec de la connexion au compte de démo",
        status,
        code,
      );
    },
  );

  it("ne met le mot de passe ni dans l'état renvoyé ni dans les logs", async () => {
    // Erreur dont le message cite le mot de passe : seuls le statut et le code sont journalisés.
    mocks.signInUsername.mockRejectedValue(
      new APIError("BAD_REQUEST", {
        code: "INVALID_PASSWORD",
        message: `refusé : ${DEMO_PASSWORD}`,
      }),
    );

    const state = await signInDemo();

    expect(JSON.stringify(state)).not.toContain(DEMO_PASSWORD);
    expect(JSON.stringify(consoleError.mock.calls)).not.toContain(DEMO_PASSWORD);
  });

  it("relance une erreur qui ne vient pas de Better Auth", async () => {
    const error = new Error("Base de données indisponible");
    mocks.signInUsername.mockRejectedValue(error);

    await expect(signInDemo()).rejects.toBe(error);
    expect(mocks.redirect).not.toHaveBeenCalled();
  });
});
