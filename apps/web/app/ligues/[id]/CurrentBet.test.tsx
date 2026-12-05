import type { BetStatus } from "@repo/core";
import type { BetView } from "@repo/db";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { CurrentBetData } from "./bet-data";
import { CurrentBet } from "./CurrentBet";
import type { RankingRow } from "./ranking-rows";

// Les actions serveur chargeraient Prisma et Better Auth : le bouton d'inscription n'en a
// besoin que pour exister, pas pour être cliqué ici.
vi.mock("../bet-actions", () => ({
  joinBetAction: vi.fn(),
  leaveBetAction: vi.fn(),
}));

const CURRENT_USER_ID = "user-sarah";

const BET: BetView = {
  id: "bet-1",
  stake: "Le perdant paie les croissants",
  startDay: "2026-12-05",
  endDay: "2026-12-13",
  createdAt: new Date("2026-12-04T10:00:00.000Z"),
  participants: [
    { id: "user-sarah", username: "Sarah_NBA", joinedAt: new Date("2026-12-04T10:00:00.000Z") },
    { id: "user-julien", username: "Julien_B", joinedAt: new Date("2026-12-04T11:00:00.000Z") },
    { id: "user-tom", username: "Tom_Fadeaway", joinedAt: new Date("2026-12-04T12:00:00.000Z") },
  ],
};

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
const TOM: RankingRow = {
  userId: "user-tom",
  username: "Tom_Fadeaway",
  isCreator: false,
  rank: 3,
  points: 7,
  predictionCount: 14,
};

const ROWS: RankingRow[] = [SARAH, JULIEN, TOM];

// Julien et Tom à égalité à la dernière place.
const TIED_ROWS: RankingRow[] = [SARAH, { ...JULIEN, points: 7 }, { ...TOM, rank: 2 }];

function render(status: BetStatus, rows: RankingRow[], loserIds: string[]): string {
  const current: CurrentBetData = { bet: BET, status, rows, loserIds };
  return renderToStaticMarkup(<CurrentBet current={current} currentUserId={CURRENT_USER_ID} />);
}

// Lignes du corps du tableau, une chaîne HTML par joueur.
function bodyRows(html: string): string[] {
  const tbody = html.split("<tbody>")[1]?.split("</tbody>")[0] ?? "";
  return tbody.split("</tr>").filter((row) => row.includes("<tr"));
}

function rowOf(html: string, username: string): string {
  const row = bodyRows(html).find((candidate) => candidate.includes(`>${username}<`));
  if (row === undefined) {
    throw new Error(`Aucune ligne pour ${username}`);
  }
  return row;
}

const LOSER_BADGE = ">Perdant<";
const PROVISIONAL_LOSER_BADGE = ">Perdant provisoire<";

describe("CurrentBet", () => {
  describe("pari terminé avec un seul perdant", () => {
    const html = render("termine", ROWS, ["user-tom"]);

    it("affiche « Perdant : » suivi du pseudo du perdant", () => {
      expect(html).toContain("Perdant : Tom_Fadeaway");
      expect(html).not.toContain("Perdants :");
    });

    it("met le badge « Perdant » sur la ligne du perdant, et sur aucune autre", () => {
      expect(bodyRows(html)).toHaveLength(3);
      expect(rowOf(html, "Tom_Fadeaway")).toContain(LOSER_BADGE);
      expect(rowOf(html, "Sarah_NBA")).not.toContain(LOSER_BADGE);
      expect(rowOf(html, "Julien_B")).not.toContain(LOSER_BADGE);
    });

    it("titre le tableau « Classement final »", () => {
      expect(html).toContain("Classement final");
    });
  });

  describe("pari terminé avec deux perdants ex æquo", () => {
    const html = render("termine", TIED_ROWS, ["user-julien", "user-tom"]);

    it("affiche « Perdants : » avec les deux pseudos, dans l'ordre du classement", () => {
      expect(html).toContain("Perdants : Julien_B, Tom_Fadeaway");
    });

    it("met le badge « Perdant » sur les deux lignes, et pas sur le premier", () => {
      expect(rowOf(html, "Julien_B")).toContain(LOSER_BADGE);
      expect(rowOf(html, "Tom_Fadeaway")).toContain(LOSER_BADGE);
      expect(rowOf(html, "Sarah_NBA")).not.toContain(LOSER_BADGE);
    });
  });

  describe("pari annulé", () => {
    const html = render("annule", [], []);

    it("explique qu'il n'y avait pas assez d'inscrits", () => {
      expect(html).toContain("Pari annulé : pas assez d&#x27;inscrits.");
    });

    it("n'affiche ni classement, ni perdant", () => {
      expect(html).not.toContain("<table");
      expect(html).not.toContain("Classement");
      expect(html).not.toContain("Perdant");
    });
  });

  describe("pari en cours avec un seul dernier", () => {
    const html = render("en-cours", ROWS, ["user-tom"]);

    it("affiche le classement du pari avec tous les joueurs", () => {
      expect(html).toContain("Classement du pari");
      expect(bodyRows(html)).toHaveLength(3);
    });

    it("affiche « Perdant provisoire : » suivi du pseudo du dernier", () => {
      expect(html).toContain("Perdant provisoire : Tom_Fadeaway");
      expect(html).not.toContain("Perdants provisoires :");
    });

    it("met le badge « Perdant provisoire » sur la ligne du dernier, et sur aucune autre", () => {
      expect(rowOf(html, "Tom_Fadeaway")).toContain(PROVISIONAL_LOSER_BADGE);
      expect(rowOf(html, "Sarah_NBA")).not.toContain(PROVISIONAL_LOSER_BADGE);
      expect(rowOf(html, "Julien_B")).not.toContain(PROVISIONAL_LOSER_BADGE);
    });

    it("n'affiche ni badge ni ligne « Perdant » définitifs", () => {
      expect(html).not.toContain(LOSER_BADGE);
      expect(html).not.toContain("Perdant :");
    });
  });

  describe("pari en cours avec deux derniers ex æquo", () => {
    const html = render("en-cours", TIED_ROWS, ["user-julien", "user-tom"]);

    it("affiche « Perdants provisoires : » avec les deux pseudos", () => {
      expect(html).toContain("Perdants provisoires : Julien_B, Tom_Fadeaway");
    });

    it("met le badge « Perdant provisoire » sur les deux lignes, et pas sur le premier", () => {
      expect(rowOf(html, "Julien_B")).toContain(PROVISIONAL_LOSER_BADGE);
      expect(rowOf(html, "Tom_Fadeaway")).toContain(PROVISIONAL_LOSER_BADGE);
      expect(rowOf(html, "Sarah_NBA")).not.toContain(PROVISIONAL_LOSER_BADGE);
    });

    it("n'affiche ni badge ni ligne « Perdant » définitifs", () => {
      expect(html).not.toContain(LOSER_BADGE);
      expect(html).not.toContain("Perdants :");
    });
  });

  describe("pari en cours où tous les joueurs sont ex æquo", () => {
    // loserIds vide : getProvisionalBetLosers ne désigne personne quand tous sont ex æquo.
    const html = render("en-cours", ROWS, []);

    it("affiche le classement sans aucun badge ni aucune ligne de perdant", () => {
      expect(bodyRows(html)).toHaveLength(3);
      expect(html).not.toContain("Perdant");
    });
  });
});
