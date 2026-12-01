import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { gamesResponseSchema, type BallDontLieGame } from "./schemas";
import { toGame } from "./to-game";

function readFixture(name: string) {
  return gamesResponseSchema.parse(
    JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8")),
  );
}

const fixture = readFixture("games-2026-11-22.json");
// Un seul match : NYK 124 - 113 SAS, finale de la NBA Cup (ist_stage "Championship").
const cupFinalFixture = readFixture("games-2025-12-16.json");

function gameById(id: number): BallDontLieGame {
  const game = fixture.data.find((g) => g.id === id);
  if (!game) {
    throw new Error(`Match ${String(id)} absent de la fixture`);
  }
  return game;
}

const atlDet = gameById(21718162);
const chiDen = gameById(21718166);
const miaOkc = gameById(21718163);
const utaDal = gameById(21718167);
const gswBos = gameById(21718170);

function cupFinal(): BallDontLieGame {
  const [game] = cupFinalFixture.data;
  if (!game) {
    throw new Error("La fixture de la finale de la NBA Cup est vide");
  }
  return game;
}

describe("toGame", () => {
  it("convertit un match terminé", () => {
    expect(toGame(atlDet)).toEqual({
      id: 21718162,
      startsAt: new Date("2026-11-22T20:30:00.000Z"),
      status: "final",
      homeTeam: { id: 1, name: "Atlanta Hawks", abbreviation: "ATL", conference: "East" },
      visitorTeam: { id: 9, name: "Detroit Pistons", abbreviation: "DET", conference: "East" },
      homeScore: 107,
      visitorScore: 97,
      isNbaCupFinal: false,
    });
  });

  it("convertit la finale de la NBA Cup", () => {
    expect(toGame(cupFinal())).toEqual({
      id: 20377171,
      startsAt: new Date("2025-12-17T01:30:00.000Z"),
      status: "final",
      homeTeam: { id: 20, name: "New York Knicks", abbreviation: "NYK", conference: "East" },
      visitorTeam: { id: 27, name: "San Antonio Spurs", abbreviation: "SAS", conference: "West" },
      homeScore: 124,
      visitorScore: 113,
      isNbaCupFinal: true,
    });
  });

  it.each([
    ["MIA-OKC, Est à domicile contre Ouest", miaOkc, "East", "West"],
    ["GSW-BOS, Ouest à domicile contre Est", gswBos, "West", "East"],
    ["UTA-DAL, deux équipes de l'Ouest", utaDal, "West", "West"],
  ] as const)("copie la conférence de chaque équipe (%s)", (_label, apiGame, home, visitor) => {
    const game = toGame(apiGame);

    expect(game.homeTeam.conference).toBe(home);
    expect(game.visitorTeam.conference).toBe(visitor);
  });

  it("copie la conférence telle que l'API la renvoie pour les 14 équipes de la fixture", () => {
    for (const apiGame of fixture.data) {
      const game = toGame(apiGame);

      expect(game.homeTeam.conference).toBe(apiGame.home_team.conference);
      expect(game.visitorTeam.conference).toBe(apiGame.visitor_team.conference);
    }
  });

  it("garde le score final après prolongation", () => {
    const game = toGame(chiDen);

    expect(game.homeScore).toBe(145);
    expect(game.visitorScore).toBe(151);
  });

  it.each(["scheduled", "postponed", "canceled"] as const)(
    "met les scores à null si le statut est %s",
    (status_state) => {
      const game = toGame({ ...atlDet, status_state });

      expect(game.homeScore).toBeNull();
      expect(game.visitorScore).toBeNull();
    },
  );

  it.each(["in_progress", "suspended", "unknown"] as const)(
    "garde les scores si le statut est %s",
    (status_state) => {
      const game = toGame({ ...atlDet, status_state });

      expect(game.homeScore).toBe(107);
      expect(game.visitorScore).toBe(97);
    },
  );

  it.each([
    ["scheduled", "scheduled"],
    ["delayed", "scheduled"],
    ["in_progress", "in_progress"],
    ["suspended", "in_progress"],
    ["unknown", "in_progress"],
    ["final", "final"],
    ["postponed", "postponed"],
    ["canceled", "canceled"],
    ["abandoned", "canceled"],
  ] as const)("convertit le statut %s en %s", (status_state, expected) => {
    expect(toGame({ ...atlDet, status_state }).status).toBe(expected);
  });

  describe("finale de la NBA Cup", () => {
    it("marque isNbaCupFinal à true quand ist_stage vaut Championship", () => {
      expect(toGame(cupFinal()).isNbaCupFinal).toBe(true);
    });

    it("marque isNbaCupFinal à false pour les 7 matchs du 22/11/2026 (ist_stage null)", () => {
      expect(fixture.data).toHaveLength(7);
      for (const apiGame of fixture.data) {
        expect(apiGame.ist_stage).toBeNull();
        expect(toGame(apiGame).isNbaCupFinal).toBe(false);
      }
    });

    it("accepte un match sans clé ist_stage et marque isNbaCupFinal à false", () => {
      // Vraie réponse du 22/11/2026 dont on supprime la clé ist_stage du premier match (ATL-DET).
      const raw = z
        .looseObject({ data: z.array(z.record(z.string(), z.unknown())) })
        .parse(
          JSON.parse(
            readFileSync(new URL("./fixtures/games-2026-11-22.json", import.meta.url), "utf8"),
          ),
        );
      const rawGame = raw.data[0];
      if (!rawGame) {
        throw new Error("La fixture doit contenir au moins un match");
      }
      delete rawGame.ist_stage;

      const result = gamesResponseSchema.safeParse(raw);

      expect(result.success).toBe(true);
      const apiGame = result.data?.data[0];
      if (!apiGame) {
        throw new Error("Le match sans ist_stage doit être conservé");
      }
      expect(apiGame).not.toHaveProperty("ist_stage");
      expect(apiGame.id).toBe(21718162);
      expect(toGame(apiGame).isNbaCupFinal).toBe(false);
    });

    it.each(["Group", "Quarterfinal", "Semifinal"])(
      "marque isNbaCupFinal à false pour un match de NBA Cup en phase %s",
      (ist_stage) => {
        // Finale réelle dont seul ist_stage est modifié : ces matchs comptent dans le classement.
        expect(toGame({ ...cupFinal(), ist_stage }).isNbaCupFinal).toBe(false);
      },
    );

    it("garde isNbaCupFinal à true pour une finale pas encore jouée", () => {
      // Finale réelle dont le statut est modifié en scheduled.
      const game = toGame({ ...cupFinal(), status_state: "scheduled" });

      expect(game.isNbaCupFinal).toBe(true);
      expect(game.homeScore).toBeNull();
    });
  });
});
