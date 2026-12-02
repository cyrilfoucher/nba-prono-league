import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { gamesResponseSchema } from "../balldontlie/schemas";
import { toGame } from "../balldontlie/to-game";
import type { Game } from "../games/types";
import type { GameSide } from "../games/winner";
import {
  getLeagueRanking,
  type RankingEntry,
  type RankingMember,
  type RankingPrediction,
} from "./ranking";

// Les 7 matchs réels du 22/11/2026, tous terminés.
const fixture = gamesResponseSchema.parse(
  JSON.parse(
    readFileSync(new URL("../balldontlie/fixtures/games-2026-11-22.json", import.meta.url), "utf8"),
  ),
);
const fixtureGames: Game[] = fixture.data.map(toGame);

function gameById(id: number): Game {
  const game = fixtureGames.find((g) => g.id === id);
  if (!game) {
    throw new Error(`Match ${String(id)} absent de la fixture`);
  }
  return game;
}

// ATL 107 - 97 DET, 20:30 UTC : victoire à domicile.
const atlDet = gameById(21718162);
// MIA 123 - 113 OKC, 23:00 UTC : victoire à domicile.
const miaOkc = gameById(21718163);
// CHI 145 - 151 DEN, 00:00 UTC : victoire à l'extérieur.
const chiDen = gameById(21718166);
// UTA 114 - 116 DAL, 00:00 UTC : victoire à l'extérieur.
const utaDal = gameById(21718167);
// GSW 88 - 87 BOS, 01:30 UTC : victoire à domicile.
const gswBos = gameById(21718170);

// Tout le monde a rejoint la ligue avant la soirée du 22/11/2026.
const before = new Date("2026-11-01T00:00:00.000Z");

function member(userId: string, joinedAt: Date = before): RankingMember {
  return { userId, joinedAt };
}

function pick(userId: string, game: Game, side: GameSide): RankingPrediction {
  return { userId, gameId: game.id, pick: side };
}

function byUser(entries: RankingEntry[], userId: string): RankingEntry {
  const entry = entries.find((e) => e.userId === userId);
  if (!entry) {
    throw new Error(`Membre ${userId} absent du classement`);
  }
  return entry;
}

describe("getLeagueRanking", () => {
  it("donne 1 point pour un bon prono et 0 pour un mauvais", () => {
    const ranking = getLeagueRanking(
      [member("alice"), member("bob")],
      [pick("alice", atlDet, "home"), pick("bob", atlDet, "visitor")],
      fixtureGames,
    );

    expect(ranking).toEqual([
      { userId: "alice", points: 1, predictionCount: 1, rank: 1, isTied: false },
      { userId: "bob", points: 0, predictionCount: 1, rank: 2, isTied: false },
    ]);
  });

  it("trie du plus grand au plus petit nombre de points", () => {
    const ranking = getLeagueRanking(
      [member("faible"), member("fort")],
      [
        pick("faible", atlDet, "visitor"),
        pick("faible", miaOkc, "home"),
        pick("fort", atlDet, "home"),
        pick("fort", miaOkc, "home"),
      ],
      fixtureGames,
    );

    expect(ranking.map((e) => e.userId)).toEqual(["fort", "faible"]);
    expect(ranking.map((e) => e.points)).toEqual([2, 1]);
  });

  it("donne le même rang aux ex æquo et saute le rang suivant (1, 2, 2, 4)", () => {
    const ranking = getLeagueRanking(
      [member("a"), member("b"), member("c"), member("d")],
      [
        // a : 3 bons pronos.
        pick("a", atlDet, "home"),
        pick("a", chiDen, "visitor"),
        pick("a", gswBos, "home"),
        // b : 2 bons, 1 mauvais.
        pick("b", atlDet, "home"),
        pick("b", chiDen, "visitor"),
        pick("b", gswBos, "visitor"),
        // c : 2 bons, 1 mauvais.
        pick("c", atlDet, "visitor"),
        pick("c", chiDen, "visitor"),
        pick("c", gswBos, "home"),
        // d : 1 bon, 2 mauvais.
        pick("d", atlDet, "visitor"),
        pick("d", chiDen, "home"),
        pick("d", gswBos, "home"),
      ],
      fixtureGames,
    );

    expect(ranking.map((e) => e.rank)).toEqual([1, 2, 2, 4]);
    expect(byUser(ranking, "a")).toEqual({
      userId: "a",
      points: 3,
      predictionCount: 3,
      rank: 1,
      isTied: false,
    });
    expect(byUser(ranking, "b").rank).toBe(2);
    expect(byUser(ranking, "c").rank).toBe(2);
    expect(ranking.map((e) => e.isTied)).toEqual([false, true, true, false]);
    expect(byUser(ranking, "d")).toEqual({
      userId: "d",
      points: 1,
      predictionCount: 3,
      rank: 4,
      isTied: false,
    });
  });

  it("donne le rang 1 à tout le monde quand tous les membres sont à égalité", () => {
    const ranking = getLeagueRanking([member("a"), member("b"), member("c")], [], fixtureGames);

    expect(ranking.map((e) => e.rank)).toEqual([1, 1, 1]);
    expect(ranking.map((e) => e.isTied)).toEqual([true, true, true]);
  });

  it("ignore un match commencé avant l'arrivée du membre, compte celui commencé après", () => {
    // Arrivée entre ATL-DET (20:30 UTC) et MIA-OKC (23:00 UTC).
    const joinedAt = new Date("2026-11-22T21:00:00.000Z");

    const ranking = getLeagueRanking(
      [member("tardif", joinedAt)],
      [pick("tardif", atlDet, "home"), pick("tardif", miaOkc, "home")],
      fixtureGames,
    );

    expect(ranking).toEqual([
      { userId: "tardif", points: 1, predictionCount: 1, rank: 1, isTied: false },
    ]);
  });

  it("ignore un mauvais prono sur un match commencé avant l'arrivée (predictionCount)", () => {
    const joinedAt = new Date("2026-11-22T21:00:00.000Z");

    const ranking = getLeagueRanking(
      [member("tardif", joinedAt)],
      [pick("tardif", atlDet, "visitor")],
      fixtureGames,
    );

    expect(ranking).toEqual([
      { userId: "tardif", points: 0, predictionCount: 0, rank: 1, isTied: false },
    ]);
  });

  it("applique la date d'arrivée propre à chaque membre", () => {
    const ranking = getLeagueRanking(
      [member("ancien"), member("tardif", new Date("2026-11-22T21:00:00.000Z"))],
      [pick("ancien", atlDet, "home"), pick("tardif", atlDet, "home")],
      fixtureGames,
    );

    expect(byUser(ranking, "ancien")).toMatchObject({ points: 1, predictionCount: 1 });
    expect(byUser(ranking, "tardif")).toMatchObject({ points: 0, predictionCount: 0 });
  });

  it.each(["scheduled", "in_progress", "postponed", "canceled"] as const)(
    "ne compte pas un match au statut %s",
    (status) => {
      // Match réel ATL-DET, seul le statut est modifié.
      const game: Game = { ...atlDet, status };

      const ranking = getLeagueRanking([member("alice")], [pick("alice", game, "home")], [game]);

      expect(ranking).toEqual([
        { userId: "alice", points: 0, predictionCount: 0, rank: 1, isTied: false },
      ]);
    },
  );

  it("ne compte pas un match final sans score", () => {
    // Match réel ATL-DET, scores retirés.
    const game: Game = { ...atlDet, homeScore: null, visitorScore: null };

    const ranking = getLeagueRanking([member("alice")], [pick("alice", game, "home")], [game]);

    expect(ranking).toEqual([
      { userId: "alice", points: 0, predictionCount: 0, rank: 1, isTied: false },
    ]);
  });

  it("ne compte pas un match final à égalité (donnée erronée, sans vainqueur)", () => {
    // Match réel ATL-DET, score modifié en 100 - 100 (impossible en NBA).
    const game: Game = { ...atlDet, homeScore: 100, visitorScore: 100 };

    const ranking = getLeagueRanking([member("alice")], [pick("alice", game, "home")], [game]);

    expect(ranking).toEqual([
      { userId: "alice", points: 0, predictionCount: 0, rank: 1, isTied: false },
    ]);
  });

  it("fait apparaître un membre sans prono avec 0 point et 0 prono", () => {
    const ranking = getLeagueRanking(
      [member("actif"), member("muet")],
      [pick("actif", utaDal, "visitor")],
      fixtureGames,
    );

    expect(ranking).toEqual([
      { userId: "actif", points: 1, predictionCount: 1, rank: 1, isTied: false },
      { userId: "muet", points: 0, predictionCount: 0, rank: 2, isTied: false },
    ]);
  });

  it("ignore les pronos d'un joueur qui n'est pas membre de la ligue", () => {
    const ranking = getLeagueRanking(
      [member("alice")],
      [pick("alice", atlDet, "home"), pick("intrus", miaOkc, "home")],
      fixtureGames,
    );

    expect(ranking).toEqual([
      { userId: "alice", points: 1, predictionCount: 1, rank: 1, isTied: false },
    ]);
  });

  it("ignore un prono sur un match absent de la liste", () => {
    const ranking = getLeagueRanking(
      [member("alice")],
      [pick("alice", atlDet, "home"), pick("alice", miaOkc, "home")],
      [atlDet],
    );

    expect(ranking).toEqual([
      { userId: "alice", points: 1, predictionCount: 1, rank: 1, isTied: false },
    ]);
  });

  it("renvoie une liste vide pour une ligue sans membre", () => {
    expect(getLeagueRanking([], [pick("alice", atlDet, "home")], fixtureGames)).toEqual([]);
  });
});
