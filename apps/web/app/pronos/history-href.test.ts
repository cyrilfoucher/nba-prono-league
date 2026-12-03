import type { PredictionHistoryOptions } from "@repo/db";
import { describe, expect, it } from "vitest";

import { historyHref } from "./history-href";

const DEFAULT_QUERY: PredictionHistoryOptions = {
  page: 1,
  pageSize: 10,
  filter: "tous",
  sort: "recents",
};

describe("historyHref", () => {
  it("renvoie /pronos#historique avec les valeurs par défaut", () => {
    expect(historyHref(DEFAULT_QUERY)).toBe("/pronos#historique");
  });

  it.each<[Partial<PredictionHistoryOptions>, string]>([
    [{ page: 3 }, "/pronos?page=3#historique"],
    [{ pageSize: 25 }, "/pronos?par-page=25#historique"],
    [{ pageSize: 50 }, "/pronos?par-page=50#historique"],
    [{ filter: "bons" }, "/pronos?resultat=bons#historique"],
    [{ filter: "rates" }, "/pronos?resultat=rates#historique"],
    [{ filter: "en-attente" }, "/pronos?resultat=en-attente#historique"],
    [{ sort: "anciens" }, "/pronos?tri=anciens#historique"],
  ])("n'ajoute que le paramètre différent du défaut : %o", (change, href) => {
    expect(historyHref({ ...DEFAULT_QUERY, ...change })).toBe(href);
  });

  it("combine plusieurs paramètres et omet ceux restés par défaut", () => {
    expect(historyHref({ ...DEFAULT_QUERY, page: 2, filter: "rates", sort: "anciens" })).toBe(
      "/pronos?page=2&resultat=rates&tri=anciens#historique",
    );
  });

  it("combine les quatre paramètres", () => {
    expect(historyHref({ page: 4, pageSize: 50, filter: "en-attente", sort: "anciens" })).toBe(
      "/pronos?page=4&par-page=50&resultat=en-attente&tri=anciens#historique",
    );
  });
});
