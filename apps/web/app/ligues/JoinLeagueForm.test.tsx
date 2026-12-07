import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { JoinLeagueForm } from "./JoinLeagueForm";

// Les actions serveur chargeraient Prisma et Better Auth : le formulaire n'en a besoin
// que pour exister, pas pour être envoyé ici.
vi.mock("./actions", () => ({
  findLeagueToJoinAction: vi.fn(),
  joinLeagueAction: vi.fn(),
}));

describe("JoinLeagueForm", () => {
  describe("sans invitation (formulaire de recherche)", () => {
    const html = renderToStaticMarkup(<JoinLeagueForm />);

    it("affiche le champ du pseudo du créateur, puis celui du code", () => {
      const usernameField = html.indexOf('name="creatorUsername"');
      const codeField = html.indexOf('name="code"');
      expect(usernameField).toBeGreaterThan(-1);
      expect(codeField).toBeGreaterThan(usernameField);
      expect(html).not.toContain('type="hidden"');
    });

    it("relie chaque libellé à son champ", () => {
      expect(html).toContain('for="field-creatorUsername"');
      expect(html).toContain('id="field-creatorUsername"');
      expect(html).toContain('for="field-code"');
      expect(html).toContain('id="field-code"');
    });

    it("indique où trouver le pseudo et le code", () => {
      expect(html).toContain("Le pseudo du créateur et le code se trouvent dans l&#x27;invitation");
    });

    it("propose de trouver la ligue", () => {
      expect(html).toContain("Trouver la ligue");
    });
  });

  it("préremplit le code venu de l'adresse", () => {
    const html = renderToStaticMarkup(<JoinLeagueForm initialCode="ABC234" />);
    expect(html).toMatch(/name="code"[^>]*value="ABC234"/);
  });

  describe("avec une invitation (page de confirmation)", () => {
    const html = renderToStaticMarkup(
      <JoinLeagueForm invitation={{ creatorUsername: "moussa_23", code: "ABC234" }} />,
    );

    it("n'affiche que le bouton, avec le pseudo et le code en champs cachés", () => {
      expect(html).toContain('type="hidden" name="creatorUsername" value="moussa_23"');
      expect(html).toContain('type="hidden" name="code" value="ABC234"');
      expect(html).not.toContain("<label");
      expect(html).toContain("Rejoindre la ligue");
    });
  });
});
