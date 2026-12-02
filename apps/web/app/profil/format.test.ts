import { describe, expect, it } from "vitest";

import { formatSignUpDate } from "./format";

describe("formatSignUpDate", () => {
  it.each([
    // Heure d'hiver (UTC+1) : 23 h 30 UTC, c'est déjà 0 h 30 le lendemain à Paris.
    ["2026-12-01T23:30:00Z", "Inscription le 2 décembre 2026"],
    ["2026-12-01T22:59:59Z", "Inscription le 1 décembre 2026"],
    // Heure d'été (UTC+2) : 22 h 30 UTC, c'est 0 h 30 le lendemain à Paris.
    ["2026-06-30T22:30:00Z", "Inscription le 1 juillet 2026"],
    ["2026-06-30T21:59:59Z", "Inscription le 30 juin 2026"],
    // Nouvel an : le jour, le mois et l'année changent ensemble.
    ["2026-12-31T23:00:00Z", "Inscription le 1 janvier 2027"],
  ])("écrit %s en « %s »", (isoDate, label) => {
    expect(formatSignUpDate(new Date(isoDate))).toBe(label);
  });
});
