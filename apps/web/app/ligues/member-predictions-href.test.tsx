import { parseHistoryPageSize } from "@repo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { HistoryPagination } from "../pronos/HistoryPagination";
import { betRankingRowHref, memberPredictionsHref } from "./member-predictions-href";

const BASE = { leagueId: "league-1", memberId: "user-julien" };

describe("memberPredictionsHref", () => {
  it("renvoie l'adresse du membre sans paramètre par défaut", () => {
    expect(memberPredictionsHref(BASE)).toBe("/ligues/league-1/membres/user-julien");
    expect(memberPredictionsHref({ ...BASE, page: 1, pageSize: 10 })).toBe(
      "/ligues/league-1/membres/user-julien",
    );
  });

  it("ajoute le pari, la page et la taille de page", () => {
    expect(memberPredictionsHref({ ...BASE, betId: "bet-1", page: 3, pageSize: 25 })).toBe(
      "/ligues/league-1/membres/user-julien?pari=bet-1&page=3&par-page=25",
    );
  });

  it("encode les identifiants dans l'adresse", () => {
    expect(memberPredictionsHref({ leagueId: "a/b", memberId: "c d", betId: "e&f" })).toBe(
      "/ligues/a%2Fb/membres/c%20d?pari=e%26f",
    );
  });
});

describe("betRankingRowHref", () => {
  const rowHref = betRankingRowHref("league-1", "bet-1", ["user-julien"]);

  it("mène un membre de la ligue à ses pronos sur la période du pari", () => {
    expect(rowHref({ userId: "user-julien" })).toBe(
      "/ligues/league-1/membres/user-julien?pari=bet-1",
    );
  });

  it("ne donne aucun lien à un participant parti de la ligue", () => {
    expect(rowHref({ userId: "user-tom" })).toBeUndefined();
  });
});

describe("pagination de la page des pronos d'un membre", () => {
  // Même construction des liens que page.tsx : par-page brut de l'adresse, lu par parseHistoryPageSize.
  function render(betId: string | undefined, rawPageSize?: string): string {
    const pageSize = parseHistoryPageSize(rawPageSize);
    return renderToStaticMarkup(
      <HistoryPagination
        page={2}
        pageCount={3}
        label="Pages des pronos"
        pageHref={(target) =>
          memberPredictionsHref({
            leagueId: BASE.leagueId,
            memberId: BASE.memberId,
            betId,
            page: target,
            pageSize,
          })
        }
      />,
    );
  }

  it("mène aux pages précédente et suivante", () => {
    const html = render(undefined);
    expect(html).toContain('rel="prev" href="/ligues/league-1/membres/user-julien"');
    expect(html).toContain('rel="next" href="/ligues/league-1/membres/user-julien?page=3"');
  });

  it("garde le pari dans l'adresse en mode pari", () => {
    const html = render("bet-1");
    expect(html).toContain('rel="prev" href="/ligues/league-1/membres/user-julien?pari=bet-1"');
    expect(html).toContain(
      'rel="next" href="/ligues/league-1/membres/user-julien?pari=bet-1&amp;page=3"',
    );
  });

  it("garde le pari et la taille de page en changeant de page", () => {
    const html = render("bet-1", "25");
    expect(html).toContain(
      'rel="prev" href="/ligues/league-1/membres/user-julien?pari=bet-1&amp;par-page=25"',
    );
    expect(html).toContain(
      'rel="next" href="/ligues/league-1/membres/user-julien?pari=bet-1&amp;page=3&amp;par-page=25"',
    );
  });
});
