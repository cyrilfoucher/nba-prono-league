import type { BetView } from "@repo/db";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { BetHistory } from "./BetHistory";
import type { PastBetData } from "./bet-data";

function bet(id: string, stake: string, startDay: string, endDay: string): BetView {
  return {
    id,
    stake,
    startDay,
    endDay,
    createdAt: new Date(`${startDay}T08:00:00.000Z`),
    participants: [],
  };
}

// Déjà du plus récent au plus ancien, comme les envoie la page.
const BETS: PastBetData[] = [
  {
    bet: bet("bet-3", "Le perdant paie le resto", "2026-12-28", "2027-01-03"),
    status: "termine",
    loserNames: ["Julien_B", "Tom_Fadeaway"],
  },
  {
    bet: bet("bet-2", "Le perdant change sa photo de profil", "2026-12-12", "2026-12-12"),
    status: "annule",
    loserNames: [],
  },
  {
    bet: bet("bet-1", "Le perdant paie les croissants", "2026-11-02", "2026-11-08"),
    status: "termine",
    loserNames: ["Tom_Fadeaway"],
  },
];

// Contenu de chaque élément de la liste, dans l'ordre du HTML.
function items(html: string): string[] {
  return html.split("</li>").filter((item) => item.includes("<li"));
}

describe("BetHistory", () => {
  const html = renderToStaticMarkup(<BetHistory bets={BETS} />);

  it("affiche les paris dans l'ordre reçu, du plus récent au plus ancien", () => {
    const rendered = items(html);
    expect(rendered).toHaveLength(3);
    expect(rendered[0]).toContain("Le perdant paie le resto");
    expect(rendered[1]).toContain("Le perdant change sa photo de profil");
    expect(rendered[2]).toContain("Le perdant paie les croissants");
  });

  it("affiche « Perdant : » ou « Perdants : » pour un pari terminé, « Annulé » sinon", () => {
    const [latest, cancelled, oldest] = items(html);
    expect(latest).toContain("Perdants : Julien_B, Tom_Fadeaway");
    expect(cancelled).toContain("Annulé");
    expect(cancelled).not.toContain("Perdant");
    expect(oldest).toContain("Perdant : Tom_Fadeaway");
  });

  it("écrit les dates avec l'année, y compris à cheval sur deux années", () => {
    const [latest, cancelled, oldest] = items(html);
    expect(latest).toContain("Du lun. 28 décembre 2026 au dim. 3 janvier 2027");
    expect(cancelled).toContain("Le sam. 12 décembre 2026");
    expect(oldest).toContain("Du lun. 2 novembre 2026 au dim. 8 novembre 2026");
  });

  it("affiche seulement le titre quand il n'y a aucun pari précédent", () => {
    const empty = renderToStaticMarkup(<BetHistory bets={[]} />);
    expect(empty).toContain("Paris précédents");
    expect(items(empty)).toHaveLength(0);
  });
});
