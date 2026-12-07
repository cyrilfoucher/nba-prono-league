import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { betRankingRowHref, memberPredictionsHref } from "../member-predictions-href";
import { LeagueRankingTable } from "./LeagueRankingTable";
import type { RankingRow } from "./ranking-rows";

const LEAGUE_ID = "league-1";
const CURRENT_USER_ID = "user-sarah";

const SARAH: RankingRow = {
  userId: "user-sarah",
  username: "Sarah_NBA",
  isCreator: true,
  rank: 1,
  points: 12,
  predictionCount: 15,
};
const JULIEN: RankingRow = {
  userId: "user-julien",
  username: "Julien_B",
  isCreator: false,
  rank: 2,
  points: 9,
  predictionCount: 15,
};
// Participant d'un pari, parti de la ligue depuis.
const TOM: RankingRow = {
  userId: "user-tom",
  username: "Tom_Fadeaway",
  isCreator: false,
  rank: 3,
  points: 7,
  predictionCount: 14,
};

function rowOf(html: string, username: string): string {
  const tbody = html.split("<tbody>")[1]?.split("</tbody>")[0] ?? "";
  const row = tbody.split("</tr>").find((candidate) => candidate.includes(`>${username}<`));
  if (row === undefined) {
    throw new Error(`Aucune ligne pour ${username}`);
  }
  return row;
}

describe("LeagueRankingTable", () => {
  describe("classement de la ligue", () => {
    const html = renderToStaticMarkup(
      <LeagueRankingTable
        labelledBy="classement"
        rows={[SARAH, JULIEN]}
        currentUserId={CURRENT_USER_ID}
        rowHref={(row) => memberPredictionsHref({ leagueId: LEAGUE_ID, memberId: row.userId })}
      />,
    );

    it("mène chaque joueur à la page de ses pronos", () => {
      expect(rowOf(html, "Sarah_NBA")).toContain('href="/ligues/league-1/membres/user-sarah"');
      expect(rowOf(html, "Julien_B")).toContain('href="/ligues/league-1/membres/user-julien"');
    });

    it("donne au lien un nom clair : « Voir les pronos de » suivi du pseudo", () => {
      expect(rowOf(html, "Julien_B")).toMatch(
        /<a [^>]*><span class="visually-hidden">Voir les pronos de <\/span><span[^>]*>Julien_B<\/span><\/a>/,
      );
    });

    it("garde les badges du créateur et du compte connecté hors du lien", () => {
      const row = rowOf(html, "Sarah_NBA");
      expect(row).toContain("(compte connecté)");
      expect(row).toContain("Créateur");
      expect(row.indexOf("</a>")).toBeLessThan(row.indexOf("(compte connecté)"));
    });
  });

  describe("classement d'un pari", () => {
    const html = renderToStaticMarkup(
      <LeagueRankingTable
        labelledBy="classement-pari"
        rows={[SARAH, JULIEN, TOM]}
        currentUserId={CURRENT_USER_ID}
        loserIds={["user-tom"]}
        rowHref={betRankingRowHref(LEAGUE_ID, "bet-1", ["user-sarah", "user-julien"])}
      />,
    );

    it("mène chaque membre à ses pronos sur la période du pari", () => {
      expect(rowOf(html, "Julien_B")).toContain(
        'href="/ligues/league-1/membres/user-julien?pari=bet-1"',
      );
    });

    it("affiche sans lien le participant parti de la ligue, avec son badge", () => {
      const row = rowOf(html, "Tom_Fadeaway");
      expect(row).not.toContain("<a ");
      expect(row).not.toContain("Voir les pronos");
      expect(row).toContain(">Perdant<");
    });
  });

  it("n'affiche aucun lien sans la prop rowHref", () => {
    const html = renderToStaticMarkup(
      <LeagueRankingTable labelledBy="classement" rows={[SARAH, JULIEN]} currentUserId="x" />,
    );
    expect(html).not.toContain("<a ");
  });
});
