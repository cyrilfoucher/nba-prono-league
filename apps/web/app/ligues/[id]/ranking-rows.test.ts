import type { RankingEntry } from "@repo/core";
import { describe, expect, it } from "vitest";

import { getRowUsernames, sortRankingRows, toRankingRows, type RankingRow } from "./ranking-rows";

describe("toRankingRows", () => {
  const members = [
    { id: "a", username: "Alice", isCreator: true },
    { id: "b", username: "Bruno", isCreator: false },
  ];

  it("ajoute le pseudo et le rôle de créateur sans toucher aux points ni au rang", () => {
    const entries: RankingEntry[] = [
      { userId: "b", points: 3, predictionCount: 4, rank: 1, isTied: false },
      { userId: "a", points: 1, predictionCount: 2, rank: 2, isTied: false },
    ];

    expect(toRankingRows(entries, members)).toEqual([
      {
        userId: "b",
        username: "Bruno",
        isCreator: false,
        points: 3,
        predictionCount: 4,
        rank: 1,
        isTied: false,
      },
      {
        userId: "a",
        username: "Alice",
        isCreator: true,
        points: 1,
        predictionCount: 2,
        rank: 2,
        isTied: false,
      },
    ]);
  });

  it("ignore une ligne dont le joueur n'est plus membre", () => {
    const entries: RankingEntry[] = [
      { userId: "z", points: 5, predictionCount: 5, rank: 1, isTied: false },
    ];

    expect(toRankingRows(entries, members)).toEqual([]);
  });
});

describe("sortRankingRows", () => {
  it("trie par rang, puis par pseudo entre ex æquo", () => {
    const rows = [
      { rank: 1, username: "Zoé" },
      { rank: 2, username: "Marc" },
      { rank: 2, username: "Chloé" },
      { rank: 4, username: "Anna" },
    ];

    expect(sortRankingRows(rows).map((row) => row.username)).toEqual([
      "Zoé",
      "Chloé",
      "Marc",
      "Anna",
    ]);
  });

  it("ne tient compte ni de la casse ni des accents", () => {
    const rows = [
      { rank: 1, username: "zack" },
      { rank: 1, username: "Émile" },
      { rank: 1, username: "bob" },
    ];

    expect(sortRankingRows(rows).map((row) => row.username)).toEqual(["bob", "Émile", "zack"]);
  });

  it("ne modifie pas le tableau reçu", () => {
    const rows = [
      { rank: 2, username: "B" },
      { rank: 1, username: "A" },
    ];

    sortRankingRows(rows);

    expect(rows.map((row) => row.username)).toEqual(["B", "A"]);
  });
});

describe("getRowUsernames", () => {
  const rows: RankingRow[] = [
    { userId: "a", username: "Alice", isCreator: true, rank: 1, points: 5, predictionCount: 6 },
    { userId: "b", username: "Bruno", isCreator: false, rank: 2, points: 3, predictionCount: 6 },
    { userId: "c", username: "Chloé", isCreator: false, rank: 3, points: 1, predictionCount: 6 },
    { userId: "d", username: "David", isCreator: false, rank: 3, points: 1, predictionCount: 4 },
  ];

  it("renvoie le pseudo d'un seul perdant", () => {
    expect(getRowUsernames(rows, ["c"])).toEqual(["Chloé"]);
  });

  it("renvoie les pseudos dans l'ordre du classement, pas dans l'ordre des ids reçus", () => {
    expect(getRowUsernames(rows, ["d", "c"])).toEqual(["Chloé", "David"]);
  });

  it("ignore un id qui n'a pas de ligne dans le classement", () => {
    expect(getRowUsernames(rows, ["z", "c"])).toEqual(["Chloé"]);
  });

  it("renvoie une liste vide sans id ou sans ligne", () => {
    expect(getRowUsernames(rows, [])).toEqual([]);
    expect(getRowUsernames([], ["a"])).toEqual([]);
  });
});
