import { describe, expect, it } from "vitest";

import { formatBetPeriod, formatLosers, formatMemberCount, formatParticipantCount } from "./format";

describe("formatMemberCount", () => {
  it.each([
    [0, "0 membre"],
    [1, "1 membre"],
    [2, "2 membres"],
    [50, "50 membres"],
  ])("écrit %i en « %s »", (count, label) => {
    expect(formatMemberCount(count)).toBe(label);
  });
});

describe("formatBetPeriod", () => {
  it("écrit un pari sur plusieurs jours en « Du … au … »", () => {
    expect(formatBetPeriod("2026-12-05", "2026-12-13")).toBe(
      "Du sam. 5 décembre au dim. 13 décembre",
    );
  });

  it("écrit un pari d'un seul jour en « Le … »", () => {
    expect(formatBetPeriod("2026-12-05", "2026-12-05")).toBe("Le sam. 5 décembre");
  });

  it("garde le bon jour de la semaine d'une année à l'autre", () => {
    expect(formatBetPeriod("2026-12-28", "2027-01-03")).toBe(
      "Du lun. 28 décembre au dim. 3 janvier",
    );
  });

  it("affiche le 31 décembre et le 1er janvier sans glisser d'un jour", () => {
    expect(formatBetPeriod("2026-12-31", "2027-01-01")).toBe(
      "Du jeu. 31 décembre au ven. 1 janvier",
    );
  });

  it.each([
    // Passage à l'heure d'hiver : le jour dure 25 h à Paris.
    ["2026-10-25", "Le dim. 25 octobre"],
    // Passage à l'heure d'été : le jour dure 23 h à Paris.
    ["2027-03-28", "Le dim. 28 mars"],
  ])("affiche %s tel quel, le jour d'un changement d'heure", (day, label) => {
    expect(formatBetPeriod(day, day)).toBe(label);
  });
});

describe("formatBetPeriod avec { withYear: true }", () => {
  it("ajoute l'année à un pari d'un seul jour", () => {
    expect(formatBetPeriod("2026-12-05", "2026-12-05", { withYear: true })).toBe(
      "Le sam. 5 décembre 2026",
    );
  });

  it("ajoute la bonne année à chaque date d'un pari à cheval sur deux années", () => {
    expect(formatBetPeriod("2026-12-28", "2027-01-03", { withYear: true })).toBe(
      "Du lun. 28 décembre 2026 au dim. 3 janvier 2027",
    );
  });

  it("garde le 31 décembre et le 1er janvier dans leur année", () => {
    expect(formatBetPeriod("2026-12-31", "2027-01-01", { withYear: true })).toBe(
      "Du jeu. 31 décembre 2026 au ven. 1 janvier 2027",
    );
  });

  it.each([
    ["sans option", undefined],
    ["avec { withYear: false }", { withYear: false }],
    ["avec un objet vide", {}],
  ])("n'affiche pas l'année %s", (_label, options) => {
    const period = formatBetPeriod("2026-12-28", "2027-01-03", options);
    expect(period).toBe("Du lun. 28 décembre au dim. 3 janvier");
    expect(period).not.toMatch(/\d{4}/);
  });
});

describe("formatParticipantCount", () => {
  it.each([
    [0, "Aucun inscrit"],
    [1, "1 inscrit"],
    [2, "2 inscrits"],
    [50, "50 inscrits"],
  ])("écrit %i en « %s »", (count, label) => {
    expect(formatParticipantCount(count)).toBe(label);
  });
});

describe("formatLosers", () => {
  it("écrit un seul perdant au singulier", () => {
    expect(formatLosers(["Tom_Fadeaway"])).toBe("Perdant : Tom_Fadeaway");
  });

  it("écrit plusieurs perdants ex æquo au pluriel, séparés par des virgules", () => {
    expect(formatLosers(["Tom_Fadeaway", "Sarah_NBA", "Julien_B"])).toBe(
      "Perdants : Tom_Fadeaway, Sarah_NBA, Julien_B",
    );
  });

  it("écrit un seul perdant provisoire au singulier", () => {
    expect(formatLosers(["Tom_Fadeaway"], { provisional: true })).toBe(
      "Perdant provisoire : Tom_Fadeaway",
    );
  });

  it("écrit plusieurs perdants provisoires au pluriel, séparés par des virgules", () => {
    expect(formatLosers(["Tom_Fadeaway", "Julien_B"], { provisional: true })).toBe(
      "Perdants provisoires : Tom_Fadeaway, Julien_B",
    );
  });
});
