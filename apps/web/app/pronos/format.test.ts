import { describe, expect, it } from "vitest";

import { formatPoints, formatRank, formatSuccessRate } from "./format";

describe("formatRank", () => {
  it.each([
    [1, "1er"],
    [2, "2e"],
    [3, "3e"],
    [10, "10e"],
    [11, "11e"],
    [21, "21e"],
  ])("écrit le rang %i en « %s »", (rank, label) => {
    expect(formatRank(rank, false)).toBe(label);
  });

  it.each([
    [1, "1er ex æquo"],
    [2, "2e ex æquo"],
  ])("ajoute « ex æquo » au rang %i partagé", (rank, label) => {
    expect(formatRank(rank, true)).toBe(label);
  });
});

describe("formatPoints", () => {
  it.each([
    [0, "0 point"],
    [1, "1 point"],
    [2, "2 points"],
    [42, "42 points"],
  ])("écrit %i en « %s »", (points, label) => {
    expect(formatPoints(points)).toBe(label);
  });
});

describe("formatSuccessRate", () => {
  // Intl sépare le nombre du « % » par une espace insécable (U+00A0).
  it.each([
    [0.995, "99,5\u00A0%"],
    [0.5, "50,0\u00A0%"],
    [1, "100,0\u00A0%"],
    [0, "0,0\u00A0%"],
  ])("écrit %f en « %s »", (rate, label) => {
    expect(formatSuccessRate(rate)).toBe(label);
  });
});
