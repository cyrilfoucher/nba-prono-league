import { describe, expect, it } from "vitest";
import {
  clampHistoryPage,
  DEFAULT_HISTORY_PAGE_SIZE,
  DEFAULT_HISTORY_RESULT_FILTER,
  DEFAULT_HISTORY_SORT,
  getHistoryPageCount,
  HISTORY_RESULT_FILTERS,
  HISTORY_SORTS,
  parseHistoryPage,
  parseHistoryPageSize,
  parseHistoryResultFilter,
  parseHistorySort,
} from "./history";

describe("parseHistoryPageSize", () => {
  it("a 10 comme taille par défaut", () => {
    expect(DEFAULT_HISTORY_PAGE_SIZE).toBe(10);
  });

  it.each([
    ["10", 10],
    ["25", 25],
    ["50", 50],
  ])("accepte la taille autorisée %s", (value, expected) => {
    expect(parseHistoryPageSize(value)).toBe(expected);
  });

  it.each([
    ["absente", undefined],
    ["non autorisée (7)", "7"],
    ["textuelle", "abc"],
    ["vide (?par-page=)", ""],
  ])("revient à la taille par défaut pour une valeur %s", (_label, value) => {
    expect(parseHistoryPageSize(value)).toBe(DEFAULT_HISTORY_PAGE_SIZE);
  });
});

describe("parseHistoryPage", () => {
  it("convertit « 3 » en nombre 3", () => {
    const page = parseHistoryPage("3");
    expect(page).toBe(3);
    expect(typeof page).toBe("number");
  });

  it.each([
    ["0 (limite exacte de page < 1)", "0"],
    ["négative", "-2"],
    ["décimale", "1.5"],
    ["textuelle", "abc"],
    ["absente", undefined],
  ])("revient à 1 pour une valeur %s", (_label, value) => {
    expect(parseHistoryPage(value)).toBe(1);
  });
});

describe("getHistoryPageCount", () => {
  it("renvoie 1 page quand il n'y a aucun prono", () => {
    expect(getHistoryPageCount(0, 10)).toBe(1);
  });

  it("renvoie 1 page quand le total remplit exactement une page", () => {
    expect(getHistoryPageCount(10, 10)).toBe(1);
  });

  it("ouvre une 2e page dès qu'un prono dépasse la première", () => {
    expect(getHistoryPageCount(11, 10)).toBe(2);
  });

  it("arrondit au supérieur pour une dernière page incomplète", () => {
    expect(getHistoryPageCount(23, 10)).toBe(3);
  });

  it.each([
    [25, 25, 1],
    [26, 25, 2],
    [50, 50, 1],
    [51, 50, 2],
  ] as const)(
    "renvoie, pour %i pronos par pages de %i, %i page(s)",
    (total, pageSize, expected) => {
      expect(getHistoryPageCount(total, pageSize)).toBe(expected);
    },
  );
});

describe("clampHistoryPage", () => {
  it("laisse inchangée une page dans les bornes", () => {
    expect(clampHistoryPage(2, 3)).toBe(2);
  });

  it("laisse inchangée la dernière page exacte", () => {
    expect(clampHistoryPage(3, 3)).toBe(3);
  });

  it("ramène une page trop grande à la dernière page", () => {
    expect(clampHistoryPage(999, 3)).toBe(3);
  });

  it("ramène une page 0 à la première page", () => {
    expect(clampHistoryPage(0, 3)).toBe(1);
  });
});

describe("parseHistoryResultFilter", () => {
  it("a « tous » comme filtre par défaut", () => {
    expect(DEFAULT_HISTORY_RESULT_FILTER).toBe("tous");
  });

  it.each(HISTORY_RESULT_FILTERS)("accepte le filtre « %s » tel quel", (filter) => {
    expect(parseHistoryResultFilter(filter)).toBe(filter);
  });

  it.each([
    ["avec une majuscule", "Rates"],
    ["inconnue", "inconnu"],
    ["absente", undefined],
  ])("revient au filtre par défaut pour une valeur %s", (_label, value) => {
    expect(parseHistoryResultFilter(value)).toBe(DEFAULT_HISTORY_RESULT_FILTER);
  });
});

describe("parseHistorySort", () => {
  it("a « recents » comme tri par défaut", () => {
    expect(DEFAULT_HISTORY_SORT).toBe("recents");
  });

  it.each(HISTORY_SORTS)("accepte le tri « %s » tel quel", (sort) => {
    expect(parseHistorySort(sort)).toBe(sort);
  });

  it.each([
    ["avec une majuscule", "Recents"],
    ["inconnue", "inconnu"],
    ["absente", undefined],
  ])("revient au tri par défaut pour une valeur %s", (_label, value) => {
    expect(parseHistorySort(value)).toBe(DEFAULT_HISTORY_SORT);
  });
});
