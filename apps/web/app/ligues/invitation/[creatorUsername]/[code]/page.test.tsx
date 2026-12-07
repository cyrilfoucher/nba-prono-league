import type {
  consumeRateLimit,
  getLeagueForMember,
  getLeagueInvitation,
  LeagueDetail,
} from "@repo/db";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { CurrentUser } from "../../../../accounts/session";
import { DEMO_RESTRICTION_MESSAGES } from "../../../../demo/accounts";
import InvitationPage from "./page";

const db = vi.hoisted(() => ({
  consumeRateLimit: vi.fn<typeof consumeRateLimit>(),
  getLeagueInvitation: vi.fn<typeof getLeagueInvitation>(),
  getLeagueForMember: vi.fn<typeof getLeagueForMember>(),
}));

// Le vrai client Prisma n'est jamais chargé : aucune connexion à Neon.
vi.mock("@repo/db", () => ({ prisma: {}, ...db }));

const PLAYER: CurrentUser = { id: "user-1", displayName: "Joueur_1", isDemo: false };
const DEMO_USER: CurrentUser = { id: "demo-user-id", displayName: "Demo", isDemo: true };

// Évite de charger Better Auth : le joueur est toujours connecté dans ces tests.
const requireCurrentUser = vi.hoisted(() => vi.fn<(path: string) => Promise<CurrentUser>>());
vi.mock("../../../../accounts/session", () => ({ requireCurrentUser }));

// connection() n'a de sens que pendant une vraie requête Next.
const connection = vi.hoisted(() => vi.fn<() => Promise<void>>());
vi.mock("next/server", () => ({ connection }));

// Le bouton « Rejoindre » est rendu, mais jamais envoyé : les actions serveur chargeraient
// Better Auth.
vi.mock("../../../actions", () => ({
  findLeagueToJoinAction: vi.fn(),
  joinLeagueAction: vi.fn(),
}));

const INVITATION = {
  id: "league-1",
  name: "Les Dunkers",
  memberCount: 3,
  creatorName: "Lebron_Fan",
};
const PARSED_INPUT = { creatorUsername: "lebron_fan", code: "ABC234" };

const MEMBER_LEAGUE: LeagueDetail = {
  id: "league-1",
  name: "Les Dunkers",
  inviteCode: "ABC234",
  createdAt: new Date("2026-11-01T12:00:00Z"),
  creatorUsername: "lebron_fan",
  creatorDisplayName: "Lebron_Fan",
  members: [],
};

const NOT_FOUND_MESSAGE = "Aucune ligue ne correspond à ce pseudo et à ce code.";
const DEMO_LEAGUE_MESSAGE = "La ligue de démo est réservée aux comptes de démo.";

// Les segments arrivent encore encodés, comme Next les fournit.
async function renderPage(creatorUsername: string, code: string): Promise<string> {
  const element = await InvitationPage({ params: Promise.resolve({ creatorUsername, code }) });
  return renderToStaticMarkup(element);
}

function allowAttempt() {
  db.consumeRateLimit.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });
}

function resetMocks(user: CurrentUser) {
  requireCurrentUser.mockReset().mockResolvedValue(user);
  connection.mockReset().mockResolvedValue(undefined);
  for (const fn of Object.values(db)) {
    fn.mockReset();
  }
}

function expectNoAttemptAndNoRead() {
  expect(db.consumeRateLimit).not.toHaveBeenCalled();
  expect(db.getLeagueInvitation).not.toHaveBeenCalled();
  expect(db.getLeagueForMember).not.toHaveBeenCalled();
}

describe("page de confirmation /ligues/invitation/[creatorUsername]/[code]", () => {
  beforeEach(() => {
    resetMocks(PLAYER);
  });

  describe("connexion", () => {
    it("revient sur cette invitation après la connexion", async () => {
      allowAttempt();
      db.getLeagueInvitation.mockResolvedValue(null);

      await renderPage("Lebron_Fan", "abc%20234");

      expect(connection).toHaveBeenCalledOnce();
      expect(requireCurrentUser).toHaveBeenCalledWith("/ligues/invitation/Lebron_Fan/abc%20234");
    });

    it("revient sur le formulaire après la connexion si un segment est mal encodé", async () => {
      await renderPage("%E0", "ABC234");

      expect(requireCurrentUser).toHaveBeenCalledWith("/ligues/rejoindre");
    });
  });

  describe("compte de démo", () => {
    beforeEach(() => {
      resetMocks(DEMO_USER);
    });

    it("refuse l'adhésion sans compter d'essai ni lire la base", async () => {
      const html = await renderPage("Lebron_Fan", "ABC234");

      expect(html).toContain(DEMO_RESTRICTION_MESSAGES.joinLeague);
      expect(html).not.toContain("Les Dunkers");
      expectNoAttemptAndNoRead();
    });
  });

  describe("adresse mal formée", () => {
    it.each([
      ["un pseudo mal encodé", "%E0", "ABC234"],
      ["un code mal encodé", "Lebron_Fan", "%E0"],
      ["un pseudo vide", "", "ABC234"],
      ["un pseudo fait d'espaces encodés", "%20%20", "ABC234"],
      ["un pseudo de 21 caractères", "a".repeat(21), "ABC234"],
      ["un code trop court", "Lebron_Fan", "ABC23"],
      ["un code trop long", "Lebron_Fan", "ABC2345"],
    ])(
      "affiche « invitation inconnue » pour %s, sans compter d'essai ni lire la base",
      async (_label, creatorUsername, code) => {
        const html = await renderPage(creatorUsername, code);

        expect(html).toContain(NOT_FOUND_MESSAGE);
        expect(html).toContain("Saisir à nouveau le pseudo et le code");
        expectNoAttemptAndNoRead();
      },
    );
  });

  describe("compteur d'essais", () => {
    it("compte un essai avant de chercher la ligue", async () => {
      allowAttempt();
      db.getLeagueInvitation.mockResolvedValue(INVITATION);
      db.getLeagueForMember.mockResolvedValue(null);

      await renderPage("Lebron_Fan", "ABC234");

      expect(db.consumeRateLimit).toHaveBeenCalledOnce();
      expect(db.consumeRateLimit.mock.calls[0]?.[1]).toBe("rl:user:user-1:join-league");
      const attemptOrder = db.consumeRateLimit.mock.invocationCallOrder[0] ?? Infinity;
      const searchOrder = db.getLeagueInvitation.mock.invocationCallOrder[0] ?? -Infinity;
      expect(attemptOrder).toBeLessThan(searchOrder);
    });

    it("affiche le message et ne lit pas la ligue quand la limite est atteinte", async () => {
      db.consumeRateLimit.mockResolvedValue({ allowed: false, retryAfterSeconds: 240 });

      const html = await renderPage("Lebron_Fan", "ABC234");

      expect(html).toContain("Trop de tentatives. Nouvel essai possible dans 4 minutes.");
      expect(db.getLeagueInvitation).not.toHaveBeenCalled();
      expect(db.getLeagueForMember).not.toHaveBeenCalled();
    });
  });

  describe("ligue de démo", () => {
    it.each(["Moussa_23", "moussa_23", "Demo"])(
      "refuse la ligue créée par %s après le compteur, sans la chercher",
      async (creatorUsername) => {
        allowAttempt();

        const html = await renderPage(creatorUsername, "ABC234");

        expect(html).toContain(DEMO_LEAGUE_MESSAGE);
        expect(db.consumeRateLimit).toHaveBeenCalledOnce();
        expect(db.getLeagueInvitation).not.toHaveBeenCalled();
        expect(db.getLeagueForMember).not.toHaveBeenCalled();
      },
    );
  });

  describe("ligue introuvable", () => {
    it("affiche « invitation inconnue » après avoir compté l'essai", async () => {
      allowAttempt();
      db.getLeagueInvitation.mockResolvedValue(null);

      const html = await renderPage("Lebron_Fan", "ABC234");

      expect(html).toContain(NOT_FOUND_MESSAGE);
      expect(db.consumeRateLimit).toHaveBeenCalledOnce();
      expect(db.getLeagueForMember).not.toHaveBeenCalled();
    });
  });

  describe("ligue trouvée", () => {
    beforeEach(() => {
      allowAttempt();
      db.getLeagueInvitation.mockResolvedValue(INVITATION);
    });

    it("cherche la ligue avec le pseudo en minuscules et le code normalisé", async () => {
      db.getLeagueForMember.mockResolvedValue(null);

      await renderPage("%20Lebron_Fan%20", "abc%20234");

      expect(db.getLeagueInvitation).toHaveBeenCalledWith(expect.anything(), PARSED_INPUT);
      expect(db.getLeagueForMember).toHaveBeenCalledWith(expect.anything(), "league-1", "user-1");
    });

    it("montre le nom, le créateur, le nombre de membres et le bouton pour rejoindre", async () => {
      db.getLeagueForMember.mockResolvedValue(null);

      const html = await renderPage("Lebron_Fan", "abc234");

      expect(html).toContain("Rejoindre la ligue « Les Dunkers » ?");
      expect(html).toContain("Créée par Lebron_Fan");
      expect(html).toContain("3 membres");
      expect(html).toContain('type="hidden" name="creatorUsername" value="lebron_fan"');
      expect(html).toContain('type="hidden" name="code" value="ABC234"');
      expect(html).toContain("Rejoindre la ligue</button>");
    });

    it("indique « déjà membre » avec un lien vers la ligue, sans bouton pour rejoindre", async () => {
      db.getLeagueForMember.mockResolvedValue(MEMBER_LEAGUE);

      const html = await renderPage("Lebron_Fan", "ABC234");

      expect(html).toContain("Déjà membre de cette ligue.");
      expect(html).toContain('href="/ligues/league-1"');
      expect(html).not.toContain('type="hidden"');
    });

    it("indique que la ligue est complète à 50 membres, sans bouton pour rejoindre", async () => {
      db.getLeagueInvitation.mockResolvedValue({ ...INVITATION, memberCount: 50 });
      db.getLeagueForMember.mockResolvedValue(null);

      const html = await renderPage("Lebron_Fan", "ABC234");

      expect(html).toContain("Cette ligue est complète (50 membres maximum).");
      expect(html).toContain("50 membres");
      expect(html).not.toContain('type="hidden"');
    });

    it("laisse rejoindre une ligue à 49 membres", async () => {
      db.getLeagueInvitation.mockResolvedValue({ ...INVITATION, memberCount: 49 });
      db.getLeagueForMember.mockResolvedValue(null);

      const html = await renderPage("Lebron_Fan", "ABC234");

      expect(html).not.toContain("Cette ligue est complète");
      expect(html).toContain('type="hidden" name="code" value="ABC234"');
    });
  });
});
