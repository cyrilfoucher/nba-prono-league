import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { InviteDetails } from "./InviteDetails";

// Le vrai bouton ne montre le lien qu'après un clic : on le remplace pour lire son chemin.
vi.mock("../CopyLinkButton", () => ({
  CopyLinkButton: ({ invitationPath }: { invitationPath: string }) => (
    <span data-testid="copy-link">{invitationPath}</span>
  ),
}));

describe("InviteDetails", () => {
  describe("ligue avec un créateur", () => {
    const html = renderToStaticMarkup(
      <InviteDetails
        inviteCode="ABC234"
        creatorUsername="moussa_23"
        creatorDisplayName="Moussa_23"
        isDemoLeague={false}
      />,
    );

    it("affiche le pseudo du créateur tel qu'il l'a saisi, puis le code", () => {
      expect(html).toContain("Pseudo du créateur");
      expect(html).toContain(">Moussa_23<");
      expect(html).not.toContain(">moussa_23<");
      expect(html).toContain(">ABC234<");
      expect(html.indexOf("Moussa_23")).toBeLessThan(html.indexOf("ABC234"));
    });

    it("passe au bouton de copie le chemin avec le pseudo en minuscules", () => {
      expect(html).toContain(">/ligues/invitation/moussa_23/ABC234<");
    });
  });

  describe("créateur qui a supprimé son compte", () => {
    const html = renderToStaticMarkup(
      <InviteDetails
        inviteCode="ABC234"
        creatorUsername={null}
        creatorDisplayName={null}
        isDemoLeague={false}
      />,
    );

    it("indique que les invitations ne sont plus possibles, sans code, pseudo ni bouton", () => {
      expect(html).toContain("Les invitations ne sont plus possibles pour cette ligue.");
      expect(html).not.toContain("ABC234");
      expect(html).not.toContain("Pseudo du créateur");
      expect(html).not.toContain('data-testid="copy-link"');
    });
  });

  describe("ligue de démo", () => {
    const html = renderToStaticMarkup(
      <InviteDetails
        inviteCode="ABC234"
        creatorUsername="demo"
        creatorDisplayName="Demo"
        isDemoLeague
      />,
    );

    it("indique que les invitations sont désactivées, sans code ni pseudo", () => {
      expect(html).toContain("Les invitations sont désactivées pour la ligue de démo.");
      expect(html).not.toContain("ABC234");
      expect(html).not.toContain("Pseudo du créateur");
      expect(html).not.toContain(">Demo<");
      expect(html).not.toContain('data-testid="copy-link"');
    });
  });
});
