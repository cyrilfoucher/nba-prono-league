import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { gamesResponseSchema } from "../balldontlie/schemas";
import { toGame } from "../balldontlie/to-game";
import type { Game } from "../games/types";
import { isPredictionVisible } from "./rules";

const fixture = gamesResponseSchema.parse(
  JSON.parse(
    readFileSync(new URL("../balldontlie/fixtures/games-2026-11-22.json", import.meta.url), "utf8"),
  ),
);

function gameById(id: number): Game {
  const game = fixture.data.find((g) => g.id === id);
  if (!game) {
    throw new Error(`Match ${String(id)} absent de la fixture`);
  }
  return toGame(game);
}

const OWNER = "user-1";
const OTHER = "user-2";

// GSW-BOS, coup d'envoi le 2026-11-23 à 01:30 UTC.
const finalGame = gameById(21718170);
const kickoff = finalGame.startsAt;
const oneMsBefore = new Date(kickoff.getTime() - 1);
const oneHourBefore = new Date(kickoff.getTime() - 60 * 60 * 1000);
const oneHourAfter = new Date(kickoff.getTime() + 60 * 60 * 1000);

// Même match, statut passé à scheduled et scores retirés : un match pas encore joué.
const scheduledGame: Game = {
  ...finalGame,
  status: "scheduled",
  homeScore: null,
  visitorScore: null,
};

describe("isPredictionVisible", () => {
  describe("son propre prono", () => {
    it("est visible avant le coup d'envoi", () => {
      expect(isPredictionVisible(scheduledGame, OWNER, OWNER, oneHourBefore)).toBe(true);
    });

    it("est visible après le coup d'envoi", () => {
      expect(isPredictionVisible(finalGame, OWNER, OWNER, oneHourAfter)).toBe(true);
    });
  });

  describe("le prono d'un autre joueur", () => {
    it("est caché une heure avant le coup d'envoi", () => {
      expect(isPredictionVisible(scheduledGame, OWNER, OTHER, oneHourBefore)).toBe(false);
    });

    it("est caché une milliseconde avant le coup d'envoi", () => {
      expect(isPredictionVisible(scheduledGame, OWNER, OTHER, oneMsBefore)).toBe(false);
    });

    it("est visible pile au coup d'envoi", () => {
      expect(isPredictionVisible(scheduledGame, OWNER, OTHER, kickoff)).toBe(true);
    });

    it("est visible après le coup d'envoi (match de la fixture, sans modification)", () => {
      expect(isPredictionVisible(finalGame, OWNER, OTHER, oneHourAfter)).toBe(true);
    });
  });

  // Même match, statut passé à postponed ou canceled et scores retirés ; « maintenant » placé
  // une heure avant le coup d'envoi : le match a encore une date à venir.
  it.each(["postponed", "canceled"] as const)(
    "cache le prono d'un autre sur un match %s dont la date est à venir",
    (status) => {
      const game: Game = { ...finalGame, status, homeScore: null, visitorScore: null };
      expect(isPredictionVisible(game, OWNER, OTHER, oneHourBefore)).toBe(false);
    },
  );
});
