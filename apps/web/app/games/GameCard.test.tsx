import { readFileSync } from "node:fs";

import { fetchGamesByDates, type Game, type GameAdvice } from "@repo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { GameCard } from "./GameCard";

// L'action serveur chargerait Prisma et Better Auth : le sélecteur n'en a besoin que pour
// exister, pas pour être envoyé ici.
vi.mock("./actions", () => ({ savePredictionAction: vi.fn() }));

// Texte du conseil : donnée de test, pas une réponse réelle de l'IA.
const ADVICE: GameAdvice = {
  winner: "visitor",
  confidence: "high",
  explanation: "Meilleure forme récente et large victoire lors du dernier face-à-face.",
};

let finalGame: Game;
let scheduledGame: Game;
let inProgressGame: Game;

beforeAll(async () => {
  const raw = readFileSync(
    new URL(
      "../../../../packages/core/src/balldontlie/fixtures/games-2026-11-22.json",
      import.meta.url,
    ),
    "utf8",
  );
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.resolve(new Response(raw, { status: 200 }))),
  );
  try {
    const games = await fetchGamesByDates(["2026-11-22"], "test-api-key");
    const game = games.find(({ status }) => status === "final");
    if (game === undefined) {
      throw new Error("La fixture du 22/11 doit contenir un match terminé.");
    }
    finalGame = game;
  } finally {
    vi.unstubAllGlobals();
  }
  // Match réel de la fixture du 22/11 ; seuls le statut et les scores sont modifiés pour en
  // faire un match à venir, puis un match en cours.
  scheduledGame = { ...finalGame, status: "scheduled", homeScore: null, visitorScore: null };
  inProgressGame = { ...finalGame, status: "in_progress" };
});

function render(game: Game, advice: GameAdvice | null, isOpen: boolean): string {
  return renderToStaticMarkup(
    <GameCard game={game} pick={null} advice={advice} isOpen={isOpen} path="/" />,
  );
}

describe("GameCard et l'avis de l'IA", () => {
  it("affiche l'avis sous le pronostic pour un match à venir qui a un conseil", () => {
    const html = render(scheduledGame, ADVICE, true);
    expect(html).toContain("Avis de l&#x27;IA</p>");
    expect(html).toContain(scheduledGame.visitorTeam.name);
    expect(html).toContain(ADVICE.explanation);
    expect(html.indexOf("Choisir le vainqueur")).toBeLessThan(html.indexOf("Avis de l&#x27;IA"));
  });

  it("n'affiche rien pour un match à venir sans conseil", () => {
    expect(render(scheduledGame, null, true)).not.toContain("Avis de l&#x27;IA");
  });

  it("n'affiche pas l'avis pour un match commencé", () => {
    expect(render(inProgressGame, ADVICE, false)).not.toContain("Avis de l&#x27;IA");
  });

  it("n'affiche pas l'avis pour un match terminé", () => {
    expect(render(finalGame, ADVICE, false)).not.toContain("Avis de l&#x27;IA");
  });

  it("ne sélectionne aucun choix à partir du conseil quand le joueur n'a pas pronostiqué", () => {
    const html = render(scheduledGame, ADVICE, true);
    expect(html).toContain('aria-pressed="false"');
    expect(html).not.toContain('aria-pressed="true"');
  });
});
