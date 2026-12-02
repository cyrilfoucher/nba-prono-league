import type { RankingEntry } from "@repo/core";
import { describe, expect, it } from "vitest";

import { sortRankingRows, toRankingRows } from "./ranking-rows";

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
