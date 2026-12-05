import { describe, expect, it } from "vitest";
import type { RankingEntry } from "../predictions/ranking";
import {
  BET_MAX_DAYS,
  betSchema,
  getBetLosers,
  getBetStatus,
  getProvisionalBetLosers,
  isBetStartAllowed,
  type BetInput,
} from "./bet";

const STAKE_MIN_MESSAGE = "Un minimum de 3 caractères est requis";
const STAKE_MAX_MESSAGE = "Un maximum de 80 caractères est autorisé";
const DATE_MESSAGE = "Date invalide";
const END_BEFORE_START_MESSAGE = "La date de fin doit être le jour du début ou plus tard";
const EMOJI_MESSAGE = "Pas d'emoji vulgaire";
const MAX_DAYS_MESSAGE = "Un pari dure 31 jours au plus";

const validInput: BetInput = {
  stake: "Le perdant paie le resto",
  startDay: "2026-12-10",
  endDay: "2026-12-20",
};

// Erreurs renvoyées par zod, réduites au chemin et au message.
function issuesFor(input: Partial<BetInput>): { path: PropertyKey[]; message: string }[] {
  const result = betSchema.safeParse({ ...validInput, ...input });
  if (result.success) {
    return [];
  }
  return result.error.issues.map((issue) => ({ path: issue.path, message: issue.message }));
}

describe("betSchema", () => {
  it("accepte un pari valide et renvoie les valeurs inchangées", () => {
    const result = betSchema.safeParse(validInput);
    expect(result.success).toBe(true);
    expect(result.data).toEqual(validInput);
  });

  describe("enjeu", () => {
    it("refuse 2 caractères", () => {
      expect(issuesFor({ stake: "ab" })).toEqual([{ path: ["stake"], message: STAKE_MIN_MESSAGE }]);
    });

    it("refuse 2 caractères entourés d'espaces (les espaces sont retirés avant le contrôle)", () => {
      expect(issuesFor({ stake: "  ab  " })).toEqual([
        { path: ["stake"], message: STAKE_MIN_MESSAGE },
      ]);
    });

    it("accepte exactement 3 caractères", () => {
      expect(issuesFor({ stake: "abc" })).toEqual([]);
    });

    it("accepte exactement 80 caractères", () => {
      expect(issuesFor({ stake: "a".repeat(80) })).toEqual([]);
    });

    it("refuse 81 caractères", () => {
      expect(issuesFor({ stake: "a".repeat(81) })).toEqual([
        { path: ["stake"], message: STAKE_MAX_MESSAGE },
      ]);
    });

    it("retire les espaces autour de l'enjeu", () => {
      const result = betSchema.safeParse({ ...validInput, stake: "  Le perdant paie le resto  " });
      expect(result.success).toBe(true);
      expect(result.data?.stake).toBe("Le perdant paie le resto");
    });

    it("refuse l'emoji 🖕", () => {
      expect(issuesFor({ stake: "Le perdant 🖕" })).toEqual([
        { path: ["stake"], message: EMOJI_MESSAGE },
      ]);
    });
  });

  describe("dates", () => {
    it("refuse une date au mauvais format", () => {
      expect(issuesFor({ startDay: "2026_12_31" })).toEqual([
        { path: ["startDay"], message: DATE_MESSAGE },
      ]);
    });

    it("refuse une date qui n'existe pas (31 février)", () => {
      expect(issuesFor({ endDay: "2026-02-31" })).toEqual([
        { path: ["endDay"], message: DATE_MESSAGE },
      ]);
    });

    it("refuse une fin avant le début, avec l'erreur sur endDay", () => {
      expect(issuesFor({ startDay: "2026-12-20", endDay: "2026-12-19" })).toEqual([
        { path: ["endDay"], message: END_BEFORE_START_MESSAGE },
      ]);
    });

    it("accepte un pari d'un seul jour (début = fin)", () => {
      expect(issuesFor({ startDay: "2026-12-10", endDay: "2026-12-10" })).toEqual([]);
    });

    it(`accepte ${String(BET_MAX_DAYS)} jours, début et fin inclus`, () => {
      expect(issuesFor({ startDay: "2026-12-10", endDay: "2027-01-09" })).toEqual([]);
    });

    it(`refuse ${String(BET_MAX_DAYS + 1)} jours`, () => {
      expect(issuesFor({ startDay: "2026-12-10", endDay: "2027-01-10" })).toEqual([
        { path: ["endDay"], message: MAX_DAYS_MESSAGE },
      ]);
    });
  });
});

describe("isBetStartAllowed", () => {
  const today = "2026-12-04";

  it("autorise un début le lendemain", () => {
    expect(isBetStartAllowed("2026-12-05", today)).toBe(true);
  });

  it("refuse un début le jour même", () => {
    expect(isBetStartAllowed("2026-12-04", today)).toBe(false);
  });

  it("refuse un début la veille", () => {
    expect(isBetStartAllowed("2026-12-03", today)).toBe(false);
  });
});

describe("getBetStatus", () => {
  const startDay = "2026-12-10";
  const endDay = "2026-12-20";

  it("est à venir avant le premier jour", () => {
    expect(getBetStatus(startDay, endDay, 3, "2026-12-09")).toBe("a-venir");
  });

  it("reste à venir sans aucun participant", () => {
    expect(getBetStatus(startDay, endDay, 0, "2026-12-09")).toBe("a-venir");
  });

  it("est en cours le premier jour", () => {
    expect(getBetStatus(startDay, endDay, 3, startDay)).toBe("en-cours");
  });

  it("est en cours au milieu du pari", () => {
    expect(getBetStatus(startDay, endDay, 3, "2026-12-15")).toBe("en-cours");
  });

  it("est en cours le dernier jour", () => {
    expect(getBetStatus(startDay, endDay, 3, endDay)).toBe("en-cours");
  });

  it("est terminé le lendemain du dernier jour", () => {
    expect(getBetStatus(startDay, endDay, 3, "2026-12-21")).toBe("termine");
  });

  it("est annulé une fois commencé avec un seul participant", () => {
    expect(getBetStatus(startDay, endDay, 1, startDay)).toBe("annule");
  });

  it("reste annulé après la fin avec un seul participant", () => {
    expect(getBetStatus(startDay, endDay, 1, "2026-12-21")).toBe("annule");
  });

  it("n'est pas annulé avec exactement 2 participants", () => {
    expect(getBetStatus(startDay, endDay, 2, startDay)).toBe("en-cours");
  });
});

describe("getBetLosers", () => {
  function entry(userId: string, points: number, rank: number, isTied: boolean): RankingEntry {
    return { userId, points, predictionCount: 5, rank, isTied };
  }

  it("renvoie le seul dernier", () => {
    const ranking = [
      entry("alice", 4, 1, false),
      entry("bob", 3, 2, false),
      entry("carl", 1, 3, false),
    ];
    expect(getBetLosers(ranking)).toEqual(["carl"]);
  });

  it("renvoie les deux ex aequo à la dernière place", () => {
    const ranking = [
      entry("alice", 4, 1, false),
      entry("bob", 1, 2, true),
      entry("carl", 1, 2, true),
    ];
    expect(getBetLosers(ranking)).toEqual(["bob", "carl"]);
  });

  it("renvoie tout le monde quand tous sont ex aequo à la première place", () => {
    const ranking = [
      entry("alice", 0, 1, true),
      entry("bob", 0, 1, true),
      entry("carl", 0, 1, true),
    ];
    expect(getBetLosers(ranking)).toEqual(["alice", "bob", "carl"]);
  });

  it("renvoie une liste vide sans classement", () => {
    expect(getBetLosers([])).toEqual([]);
  });
});

describe("getProvisionalBetLosers", () => {
  function entry(userId: string, points: number, rank: number, isTied: boolean): RankingEntry {
    return { userId, points, predictionCount: 5, rank, isTied };
  }

  it("renvoie le seul dernier", () => {
    const ranking = [
      entry("alice", 4, 1, false),
      entry("bob", 3, 2, false),
      entry("carl", 1, 3, false),
    ];
    expect(getProvisionalBetLosers(ranking)).toEqual(["carl"]);
  });

  it("renvoie les deux ex aequo à la dernière place", () => {
    const ranking = [
      entry("alice", 4, 1, false),
      entry("bob", 1, 2, true),
      entry("carl", 1, 2, true),
    ];
    expect(getProvisionalBetLosers(ranking)).toEqual(["bob", "carl"]);
  });

  it("ne renvoie personne quand tous sont ex aequo", () => {
    const ranking = [
      entry("alice", 0, 1, true),
      entry("bob", 0, 1, true),
      entry("carl", 0, 1, true),
    ];
    expect(getProvisionalBetLosers(ranking)).toEqual([]);
  });

  it("renvoie une liste vide sans classement", () => {
    expect(getProvisionalBetLosers([])).toEqual([]);
  });

  it("ne désigne pas le seul participant comme perdant", () => {
    expect(getProvisionalBetLosers([entry("alice", 2, 1, false)])).toEqual([]);
  });
});
