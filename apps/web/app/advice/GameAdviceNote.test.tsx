import type { GameAdvice } from "@repo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { GameAdviceNote } from "./GameAdviceNote";

// Texte du conseil : donnée de test, pas une réponse réelle de l'IA.
const ADVICE: GameAdvice = {
  winner: "home",
  confidence: "medium",
  explanation: "Meilleur bilan sur les 10 derniers matchs et avantage du terrain.",
};

function render(advice: GameAdvice): string {
  return renderToStaticMarkup(
    <GameAdviceNote
      advice={advice}
      homeTeamName="Atlanta Hawks"
      visitorTeamName="Detroit Pistons"
    />,
  );
}

describe("GameAdviceNote", () => {
  it("affiche le titre « Avis de l'IA » sans créer de repère par match", () => {
    const html = render(ADVICE);
    expect(html).toContain("Avis de l&#x27;IA</p>");
    // Un repère nommé par carte encombrerait la liste des repères des lecteurs d'écran.
    expect(html).not.toContain("<section");
    expect(html).not.toContain("aria-label");
  });

  it("affiche l'équipe à domicile quand l'IA la propose", () => {
    const html = render(ADVICE);
    expect(html).toContain("Atlanta Hawks");
    expect(html).not.toContain("Detroit Pistons");
  });

  it("affiche l'équipe à l'extérieur quand l'IA la propose", () => {
    const html = render({ ...ADVICE, winner: "visitor" });
    expect(html).toContain("Detroit Pistons");
    expect(html).not.toContain("Atlanta Hawks");
  });

  it("affiche la confiance en français", () => {
    expect(render(ADVICE)).toContain(">moyenne</dd>");
    expect(render({ ...ADVICE, confidence: "low" })).toContain(">faible</dd>");
    expect(render({ ...ADVICE, confidence: "high" })).toContain(">forte</dd>");
  });

  it("affiche l'explication et la mention d'un avis généré par une IA", () => {
    const html = render(ADVICE);
    expect(html).toContain(ADVICE.explanation);
    expect(html).toContain("Avis indicatif généré par une IA");
    expect(html).toContain("Le pronostic reste au choix du joueur.");
  });

  it("ne propose aucun bouton ni lien", () => {
    const html = render(ADVICE);
    expect(html).not.toContain("<button");
    expect(html).not.toContain("<a ");
  });
});
