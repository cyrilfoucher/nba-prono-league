import { prisma, resetDemo } from "@repo/db";
import { hashPassword } from "better-auth/crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DEMO_ACCOUNT, DEMO_LEAGUE_NAME, DEMO_PLAYERS } from "../../../demo/accounts";
import { GET } from "./route";

// Même nom et même message que la vraie classe de packages/db/src/demo.ts.
const { DemoAccountConflictError } = vi.hoisted(() => ({
  DemoAccountConflictError: class extends Error {
    constructor() {
      super("Un compte existant porte un pseudo de démo sans avoir l'e-mail de démo attendu.");
      this.name = "DemoAccountConflictError";
    }
  },
}));

// La fabrique remplace tout le module : le vrai client Prisma n'est jamais chargé.
vi.mock("@repo/db", () => ({
  prisma: { fake: "prisma" },
  resetDemo: vi.fn(),
  DemoAccountConflictError,
}));
// Seul le hachage est simulé (scrypt est lent) : generateRandomString reste le vrai.
vi.mock("better-auth/crypto", async (importOriginal) => ({
  ...(await importOriginal<typeof import("better-auth/crypto")>()),
  hashPassword: vi.fn(),
}));

const RESET_SECRET = "test-demo-reset-secret";
// Valeur repérable : elle ne doit apparaître dans aucune réponse ni aucun log.
const DEMO_PASSWORD = "MDP-DEMO-REPERABLE-7f3a9c";
const PASSWORD_HASH = "hash-factice";

// 6 comptes (démo et 5 joueurs fictifs) × 7 matchs terminés.
const RESULT = { players: 5, games: 7, predictions: 42 };

function resetRequest(authorization: string | null = `Bearer ${RESET_SECRET}`) {
  const headers = new Headers();
  if (authorization !== null) {
    headers.set("authorization", authorization);
  }
  return new Request("http://localhost/api/demo/reset", { headers });
}

function spyOnConsole() {
  return [
    vi.spyOn(console, "error").mockImplementation(() => undefined),
    vi.spyOn(console, "warn").mockImplementation(() => undefined),
    vi.spyOn(console, "log").mockImplementation(() => undefined),
    vi.spyOn(console, "info").mockImplementation(() => undefined),
  ];
}

type ConsoleSpies = ReturnType<typeof spyOnConsole>;

function loggedText(spies: ConsoleSpies): string {
  return JSON.stringify(spies.flatMap((spy) => spy.mock.calls));
}

describe("GET /api/demo/reset", () => {
  let consoleSpies: ConsoleSpies;

  beforeEach(() => {
    vi.stubEnv("DEMO_RESET_SECRET", RESET_SECRET);
    vi.stubEnv("DEMO_PASSWORD", DEMO_PASSWORD);
    vi.stubEnv("DATABASE_URL", "postgresql://test");
    vi.mocked(hashPassword).mockResolvedValue(PASSWORD_HASH);
    vi.mocked(resetDemo).mockResolvedValue(RESULT);
    consoleSpies = spyOnConsole();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.resetAllMocks();
    vi.restoreAllMocks();
  });

  describe("configuration et authentification", () => {
    it("renvoie 500 avec le nom de la variable si DEMO_RESET_SECRET est absent", async () => {
      vi.stubEnv("DEMO_RESET_SECRET", undefined);

      const response = await GET(resetRequest());

      expect(response.status).toBe(500);
      await expect(response.json()).resolves.toEqual({
        error: "Variable d'environnement manquante : DEMO_RESET_SECRET",
      });
      expect(resetDemo).not.toHaveBeenCalled();
    });

    it("renvoie 500 avec le nom de la variable si DEMO_PASSWORD est absent", async () => {
      vi.stubEnv("DEMO_PASSWORD", undefined);

      const response = await GET(resetRequest());

      expect(response.status).toBe(500);
      await expect(response.json()).resolves.toEqual({
        error: "Variable d'environnement manquante : DEMO_PASSWORD",
      });
      expect(resetDemo).not.toHaveBeenCalled();
    });

    it("renvoie 500 avec le nom de la variable si DATABASE_URL est absent", async () => {
      vi.stubEnv("DATABASE_URL", undefined);

      const response = await GET(resetRequest());

      expect(response.status).toBe(500);
      await expect(response.json()).resolves.toEqual({
        error: "Variable d'environnement manquante : DATABASE_URL",
      });
      expect(resetDemo).not.toHaveBeenCalled();
    });

    it("traite une variable vide comme absente", async () => {
      vi.stubEnv("DEMO_PASSWORD", "");

      const response = await GET(resetRequest());

      expect(response.status).toBe(500);
      expect(resetDemo).not.toHaveBeenCalled();
    });

    it("renvoie 401 sans en-tête Authorization", async () => {
      const response = await GET(resetRequest(null));

      expect(response.status).toBe(401);
      await expect(response.json()).resolves.toEqual({ error: "Non autorisé" });
      expect(resetDemo).not.toHaveBeenCalled();
    });

    it("renvoie 401 avec un mauvais secret de même longueur", async () => {
      const wrong = "x".repeat(RESET_SECRET.length);

      const response = await GET(resetRequest(`Bearer ${wrong}`));

      expect(response.status).toBe(401);
      expect(resetDemo).not.toHaveBeenCalled();
    });

    it("renvoie 401 avec un secret de longueur différente", async () => {
      const response = await GET(resetRequest("Bearer court"));

      expect(response.status).toBe(401);
      expect(resetDemo).not.toHaveBeenCalled();
    });

    it("renvoie 401 avec le secret sans le préfixe Bearer", async () => {
      const response = await GET(resetRequest(RESET_SECRET));

      expect(response.status).toBe(401);
    });

    it("renvoie 401 avec le secret de la collecte", async () => {
      vi.stubEnv("CRON_SECRET", "test-cron-secret");

      const response = await GET(resetRequest("Bearer test-cron-secret"));

      expect(response.status).toBe(401);
    });

    it("ne révèle pas une variable manquante à un appelant non authentifié", async () => {
      vi.stubEnv("DEMO_PASSWORD", undefined);

      const response = await GET(resetRequest(null));

      expect(response.status).toBe(401);
      await expect(response.json()).resolves.toEqual({ error: "Non autorisé" });
    });
  });

  describe("mot de passe de démo", () => {
    it.each([
      ["11 caractères", "MDP-REPERE1"],
      ["129 caractères", `MDP-REPERE-${"x".repeat(118)}`],
    ])("renvoie 500 pour un mot de passe de %s, sans le citer", async (_description, password) => {
      vi.stubEnv("DEMO_PASSWORD", password);

      const response = await GET(resetRequest());
      const body = await response.text();

      expect(response.status).toBe(500);
      expect(JSON.parse(body)).toEqual({
        error: "DEMO_PASSWORD ne respecte pas les règles des mots de passe",
      });
      expect(body).not.toContain("MDP-REPERE");
      expect(loggedText(consoleSpies)).not.toContain("MDP-REPERE");
      expect(hashPassword).not.toHaveBeenCalled();
      expect(resetDemo).not.toHaveBeenCalled();
    });

    it.each([
      ["12 caractères", "MDP-REPERE12"],
      ["128 caractères", `MDP-REPERE-${"x".repeat(117)}`],
    ])("accepte un mot de passe de %s", async (_description, password) => {
      vi.stubEnv("DEMO_PASSWORD", password);

      const response = await GET(resetRequest());

      expect(response.status).toBe(200);
    });
  });

  describe("réinitialisation", () => {
    it("hache le mot de passe et passe les comptes de démo à resetDemo", async () => {
      // 23 h 30 à New York le 21, déjà le 22 à Paris : le jour passé est celui de Paris.
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2026-11-22T04:30:00Z"));

      const response = await GET(resetRequest());

      expect(response.status).toBe(200);
      await expect(response.json()).resolves.toEqual(RESULT);
      expect(hashPassword).toHaveBeenCalledExactlyOnceWith(DEMO_PASSWORD);
      expect(resetDemo).toHaveBeenCalledExactlyOnceWith(
        prisma,
        {
          // Avec le taux de réussite du compte de démo, pour ses pronos générés.
          account: { ...DEMO_ACCOUNT, passwordHash: PASSWORD_HASH },
          players: DEMO_PLAYERS,
          leagueName: DEMO_LEAGUE_NAME,
          today: "2026-11-22",
        },
        expect.any(Function),
      );
    });

    it("donne à resetDemo un générateur d'ids au format de Better Auth", async () => {
      await GET(resetRequest());

      const generateId = vi.mocked(resetDemo).mock.calls[0]?.[2];
      const first = generateId?.();
      expect(first).toMatch(/^[a-zA-Z0-9]{32}$/);
      expect(generateId?.()).not.toBe(first);
    });

    it("renvoie le résultat d'une démo sans match terminé", async () => {
      vi.mocked(resetDemo).mockResolvedValue({ players: 5, games: 0, predictions: 0 });

      const response = await GET(resetRequest());

      expect(response.status).toBe(200);
      await expect(response.json()).resolves.toEqual({ players: 5, games: 0, predictions: 0 });
    });

    it("renvoie 500 sans citer ni pseudo ni e-mail quand un vrai compte porte un pseudo de démo", async () => {
      vi.mocked(resetDemo).mockRejectedValue(new DemoAccountConflictError());

      const response = await GET(resetRequest());
      const body = await response.text();

      expect(response.status).toBe(500);
      expect(JSON.parse(body)).toEqual({
        error: "Réinitialisation annulée : un compte existant porte un pseudo de démo",
      });
      for (const user of [DEMO_ACCOUNT, ...DEMO_PLAYERS]) {
        expect(body.toLowerCase()).not.toContain(user.username.toLowerCase());
        expect(body.toLowerCase()).not.toContain(user.email.toLowerCase());
      }
      expect(body).not.toContain("@");
      expect(consoleSpies[0]).toHaveBeenCalledExactlyOnceWith(
        "Échec de la réinitialisation de la démo",
        { name: "DemoAccountConflictError" },
      );
    });

    it("renvoie 500 et ne journalise que le nom et le code d'une erreur Prisma", async () => {
      // Erreur qui transporte des valeurs de la base : elles ne doivent pas finir dans les logs.
      const error = Object.assign(
        new Error("Unique constraint failed: demo@demo.invalid / vrai@example.com"),
        {
          name: "PrismaClientKnownRequestError",
          code: "P2002",
          meta: { target: ["email"], value: "vrai@example.com" },
        },
      );
      vi.mocked(resetDemo).mockRejectedValue(error);

      const response = await GET(resetRequest());

      expect(response.status).toBe(500);
      await expect(response.json()).resolves.toEqual({
        error: "Échec de la réinitialisation en base",
      });
      expect(consoleSpies[0]).toHaveBeenCalledExactlyOnceWith(
        "Échec de la réinitialisation de la démo",
        { name: "PrismaClientKnownRequestError", code: "P2002" },
      );
      expect(loggedText(consoleSpies)).not.toContain("@");
    });

    it("journalise UnknownError pour une valeur levée qui n'est pas une Error", async () => {
      vi.mocked(resetDemo).mockRejectedValue("panne");

      const response = await GET(resetRequest());

      expect(response.status).toBe(500);
      expect(consoleSpies[0]).toHaveBeenCalledExactlyOnceWith(
        "Échec de la réinitialisation de la démo",
        { name: "UnknownError" },
      );
    });

    it("ignore un code qui n'est pas une chaîne", async () => {
      vi.mocked(resetDemo).mockRejectedValue(Object.assign(new Error("délai"), { code: 42 }));

      await GET(resetRequest());

      expect(consoleSpies[0]).toHaveBeenCalledExactlyOnceWith(
        "Échec de la réinitialisation de la démo",
        { name: "Error" },
      );
    });

    it("renvoie 500 si le hachage échoue, sans appeler resetDemo", async () => {
      vi.mocked(hashPassword).mockRejectedValue(new Error("scrypt indisponible"));

      const response = await GET(resetRequest());

      expect(response.status).toBe(500);
      await expect(response.json()).resolves.toEqual({
        error: "Échec de la réinitialisation en base",
      });
      expect(resetDemo).not.toHaveBeenCalled();
    });
  });

  describe("DEMO_PASSWORD reste secret", () => {
    it.each([
      ["succès", () => undefined],
      [
        "conflit",
        () => {
          vi.mocked(resetDemo).mockRejectedValue(new DemoAccountConflictError());
        },
      ],
      [
        "erreur en base qui cite le mot de passe",
        () => {
          vi.mocked(resetDemo).mockRejectedValue(
            Object.assign(new Error(`valeur refusée : ${DEMO_PASSWORD}`), { code: "P2000" }),
          );
        },
      ],
      [
        "hachage en échec qui cite le mot de passe",
        () => {
          vi.mocked(hashPassword).mockRejectedValue(new Error(`hachage de ${DEMO_PASSWORD}`));
        },
      ],
      [
        "DATABASE_URL manquante",
        () => {
          vi.stubEnv("DATABASE_URL", undefined);
        },
      ],
    ])("n'apparaît ni dans la réponse ni dans les logs (%s)", async (_description, setUp) => {
      setUp();

      const response = await GET(resetRequest());
      const body = await response.text();

      expect(body).not.toContain(DEMO_PASSWORD);
      expect(JSON.stringify([...response.headers])).not.toContain(DEMO_PASSWORD);
      expect(loggedText(consoleSpies)).not.toContain(DEMO_PASSWORD);
    });
  });
});
