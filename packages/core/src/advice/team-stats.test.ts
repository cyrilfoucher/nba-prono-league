import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { gamesResponseSchema } from "../balldontlie/schemas";
import { toGame } from "../balldontlie/to-game";
import type { Game, GameStatus, Team } from "../games/types";
import {
  buildAdvicePrompt,
  getHeadToHead,
  getHomeAwayRecord,
  getRecentForm,
  getRecord,
  getTeamResult,
  RECENT_FORM_GAMES,
} from "./team-stats";

const fixture = gamesResponseSchema.parse(
  JSON.parse(
    readFileSync(new URL("../balldontlie/fixtures/games-2026-11-22.json", import.meta.url), "utf8"),
  ),
);

// Les 7 matchs réels du 22/11/2026, tous terminés.
const fixtureGames: Game[] = fixture.data.map(toGame);

function gameById(id: number): Game {
  const game = fixtureGames.find((g) => g.id === id);
  if (!game) {
    throw new Error(`Match ${String(id)} absent de la fixture`);
  }
  return game;
}

const teams = new Map<string, Team>(
  fixtureGames.flatMap((g) => [g.homeTeam, g.visitorTeam]).map((t) => [t.abbreviation, t]),
);

function team(abbreviation: string): Team {
  const found = teams.get(abbreviation);
  if (!found) {
    throw new Error(`Équipe ${abbreviation} absente de la fixture`);
  }
  return found;
}

// Match dérivé d'un vrai match de la fixture (ADR 0005) : même identifiant et même date,
// seuls l'affiche, les scores et le statut sont modifiés.
function derived(
  baseId: number,
  home: string,
  visitor: string,
  homeScore: number | null,
  visitorScore: number | null,
  status: GameStatus = "final",
): Game {
  return {
    ...gameById(baseId),
    homeTeam: team(home),
    visitorTeam: team(visitor),
    homeScore,
    visitorScore,
    status,
  };
}

// Matchs réels, sans modification.
// ATL 107 - 97 DET (20:30 UTC), MIA 123 - 113 OKC (23:00), CHI 145 - 151 DEN (00:00).
const atlDet = gameById(21718162);
const miaOkc = gameById(21718163);
const chiDen = gameById(21718166);

const ATL = team("ATL").id;
const DET = team("DET").id;
const CHI = team("CHI").id;
const DEN = team("DEN").id;

describe("getTeamResult", () => {
  it("renvoie win pour l'équipe à domicile qui gagne", () => {
    expect(getTeamResult(atlDet, ATL)).toBe("win");
  });

  it("renvoie loss pour l'équipe à l'extérieur qui perd", () => {
    expect(getTeamResult(atlDet, DET)).toBe("loss");
  });

  it("renvoie win pour l'équipe à l'extérieur qui gagne", () => {
    expect(getTeamResult(chiDen, DEN)).toBe("win");
  });

  it("renvoie loss pour l'équipe à domicile qui perd", () => {
    expect(getTeamResult(chiDen, CHI)).toBe("loss");
  });

  it("renvoie null pour un match pas encore commencé", () => {
    // ATL - DET repassé en « scheduled », sans score.
    const scheduled = derived(21718162, "ATL", "DET", null, null, "scheduled");
    expect(getTeamResult(scheduled, ATL)).toBeNull();
    expect(getTeamResult(scheduled, DET)).toBeNull();
  });

  it("renvoie null pour un match en cours, même si une équipe mène", () => {
    // ATL - DET repassé en « in_progress », ATL mène 50 - 40.
    const inProgress = derived(21718162, "ATL", "DET", 50, 40, "in_progress");
    expect(getTeamResult(inProgress, ATL)).toBeNull();
  });

  it("renvoie null pour un match terminé à égalité (donnée erronée)", () => {
    // ATL - DET avec un score modifié à 100 - 100, impossible en NBA.
    const tie = derived(21718162, "ATL", "DET", 100, 100);
    expect(getTeamResult(tie, ATL)).toBeNull();
  });

  it("renvoie null pour une équipe qui n'a pas joué ce match", () => {
    expect(getTeamResult(atlDet, CHI)).toBeNull();
  });
});

describe("getRecord", () => {
  it("compte les victoires et les défaites d'une équipe", () => {
    // ATL joue quatre matchs : l'affiche et les scores de trois matchs réels sont modifiés.
    const games = [
      atlDet,
      derived(21718163, "MIA", "ATL", 100, 110),
      derived(21718165, "ATL", "WAS", 99, 101),
      derived(21718169, "NYK", "ATL", 120, 100),
      miaOkc,
    ];
    expect(getRecord(games, ATL)).toEqual({ wins: 2, losses: 2 });
  });

  it("ignore les matchs non terminés", () => {
    // Deux matchs ATL modifiés : l'un programmé, l'autre en cours avec ATL devant.
    const games = [
      atlDet,
      derived(21718163, "MIA", "ATL", null, null, "scheduled"),
      derived(21718165, "ATL", "WAS", 60, 40, "in_progress"),
    ];
    expect(getRecord(games, ATL)).toEqual({ wins: 1, losses: 0 });
  });

  it("renvoie 0-0 pour une liste vide", () => {
    expect(getRecord([], ATL)).toEqual({ wins: 0, losses: 0 });
  });

  it("renvoie 0-0 pour une équipe absente de tous les matchs", () => {
    expect(getRecord([atlDet, miaOkc], CHI)).toEqual({ wins: 0, losses: 0 });
  });
});

describe("getRecentForm", () => {
  // Cinq matchs d'ATL, aux vraies dates de la fixture, volontairement dans le désordre.
  // Affiches, scores et statuts modifiés sauf pour atlDet (réel).
  const outOfOrder = [
    atlDet, // 20:30 UTC, victoire
    derived(21718170, "ATL", "BOS", null, null, "scheduled"), // 01:30, pas encore joué
    derived(21718163, "MIA", "ATL", 100, 110), // 23:00, victoire
    derived(21718169, "NYK", "ATL", 120, 100), // 01:00, défaite
    derived(21718165, "ATL", "WAS", 116, 96), // 00:00, victoire
  ];

  it("ne garde que les matchs terminés les plus récents, même dans le désordre", () => {
    // Les 3 plus récents terminés : 01:00 (défaite), 00:00 (victoire), 23:00 (victoire).
    expect(getRecentForm(outOfOrder, ATL, 3)).toEqual({ wins: 2, losses: 1 });
  });

  it("garde un seul match : le plus récent terminé", () => {
    expect(getRecentForm(outOfOrder, ATL, 1)).toEqual({ wins: 0, losses: 1 });
  });

  it("prend tous les matchs terminés quand count dépasse leur nombre", () => {
    expect(getRecentForm(outOfOrder, ATL, 10)).toEqual({ wins: 3, losses: 1 });
  });

  it("ne compte pas les matchs des autres équipes dans les count derniers", () => {
    // miaOkc et chiDen sont plus récents ou contemporains mais ne concernent pas ATL.
    const games = [miaOkc, chiDen, atlDet];
    expect(getRecentForm(games, ATL, 1)).toEqual({ wins: 1, losses: 0 });
  });

  it("renvoie 0-0 pour count à 0 ou une liste vide", () => {
    expect(getRecentForm(outOfOrder, ATL, 0)).toEqual({ wins: 0, losses: 0 });
    expect(getRecentForm([], ATL, 10)).toEqual({ wins: 0, losses: 0 });
  });

  it("ne modifie pas le tableau reçu", () => {
    const games = [...outOfOrder];
    getRecentForm(games, ATL, 3);
    expect(games).toEqual(outOfOrder);
    expect(games.map((g) => g.startsAt.toISOString())).toEqual(
      outOfOrder.map((g) => g.startsAt.toISOString()),
    );
  });
});

describe("getHomeAwayRecord", () => {
  it("sépare les matchs à domicile et à l'extérieur", () => {
    // Affiches et scores modifiés sauf atlDet (réel).
    const games = [
      atlDet, // domicile, victoire
      derived(21718165, "ATL", "WAS", 99, 101), // domicile, défaite
      derived(21718169, "ATL", "NYK", 110, 100), // domicile, victoire
      derived(21718163, "MIA", "ATL", 100, 110), // extérieur, victoire
      derived(21718170, "BOS", "ATL", null, null, "scheduled"), // extérieur, ignoré
      chiDen, // ATL absent
    ];
    expect(getHomeAwayRecord(games, ATL)).toEqual({
      home: { wins: 2, losses: 1 },
      away: { wins: 1, losses: 0 },
    });
  });

  it("renvoie 0-0 des deux côtés pour une liste vide", () => {
    expect(getHomeAwayRecord([], ATL)).toEqual({
      home: { wins: 0, losses: 0 },
      away: { wins: 0, losses: 0 },
    });
  });
});

describe("getHeadToHead", () => {
  // ATL - DET dans les deux sens, plus des matchs contre d'autres adversaires.
  // Affiches et scores modifiés sauf atlDet et miaOkc (réels).
  const games = [
    atlDet, // ATL à domicile, victoire d'ATL
    derived(21718163, "DET", "ATL", 100, 110), // ATL à l'extérieur, victoire d'ATL
    derived(21718165, "DET", "ATL", 120, 101), // ATL à l'extérieur, défaite d'ATL
    derived(21718169, "ATL", "MIA", 90, 100), // autre adversaire, ignoré
    derived(21718170, "DET", "BOS", 80, 120), // DET contre un autre, ignoré
    miaOkc,
  ];

  it("ne garde que les matchs entre les deux équipes, dans les deux sens", () => {
    expect(getHeadToHead(games, ATL, DET)).toEqual({ wins: 2, losses: 1 });
  });

  it("donne le bilan inverse du point de vue de l'adversaire", () => {
    expect(getHeadToHead(games, DET, ATL)).toEqual({ wins: 1, losses: 2 });
  });

  it("renvoie 0-0 quand les équipes ne se sont jamais affrontées", () => {
    expect(getHeadToHead(games, ATL, CHI)).toEqual({ wins: 0, losses: 0 });
  });
});

describe("buildAdvicePrompt", () => {
  it("écrit la forme, le bilan à domicile de l'hôte, à l'extérieur du visiteur et les confrontations", () => {
    // Match à pronostiquer : ATL - DET repassé en « scheduled », sans score.
    const upcoming = derived(21718162, "ATL", "DET", null, null, "scheduled");
    // Affiches et scores modifiés sauf atlDet et miaOkc (réels).
    const seasonGames = [
      atlDet, // ATL domicile victoire, DET extérieur défaite
      derived(21718163, "DET", "ATL", 110, 100), // DET domicile victoire, ATL extérieur défaite
      derived(21718165, "ATL", "MIA", 120, 101), // ATL domicile victoire
      derived(21718169, "BOS", "DET", 100, 90), // DET extérieur défaite
      derived(21718170, "DET", "NYK", 95, 99), // DET domicile défaite
      miaOkc, // ni ATL ni DET
    ];
    // ATL : forme 2-1, domicile 2-0, extérieur 0-1.
    // DET : forme 1-3, domicile 1-1, extérieur 0-2.
    // Confrontations du point de vue d'ATL : 1-1.
    expect(buildAdvicePrompt(upcoming, seasonGames)).toEqual(
      [
        "Atlanta Hawks (domicile) contre Detroit Pistons (extérieur).",
        "Atlanta Hawks : 2 victoires et 1 défaites sur les 10 derniers matchs, 2-0 à domicile.",
        "Detroit Pistons : 1 victoires et 3 défaites sur les 10 derniers matchs, 0-2 à l'extérieur.",
        "Confrontations cette saison : Atlanta Hawks 1-1.",
      ].join("\n"),
    );
  });

  it("écrit des bilans à 0 quand aucun match de la saison n'est terminé", () => {
    const upcoming = derived(21718162, "ATL", "DET", null, null, "scheduled");
    expect(buildAdvicePrompt(upcoming, [upcoming])).toEqual(
      [
        "Atlanta Hawks (domicile) contre Detroit Pistons (extérieur).",
        "Atlanta Hawks : 0 victoires et 0 défaites sur les 10 derniers matchs, 0-0 à domicile.",
        "Detroit Pistons : 0 victoires et 0 défaites sur les 10 derniers matchs, 0-0 à l'extérieur.",
        "Confrontations cette saison : Atlanta Hawks 0-0.",
      ].join("\n"),
    );
  });

  it("limite la forme aux RECENT_FORM_GAMES derniers matchs, mais pas les bilans domicile et confrontations", () => {
    // Le même match réel ATL - DET (20:30 UTC) copié dix fois avec un score inversé
    // (90 - 100, défaite d'ATL), plus GSW - BOS (01:30 UTC) transformé en ATL - BOS
    // 110 - 100. Répéter un match est impossible en vrai : c'est le seul moyen d'avoir
    // plus de dix matchs terminés pour une équipe avec les fixtures disponibles.
    const upcoming = derived(21718162, "ATL", "DET", null, null, "scheduled");
    const losses = Array.from({ length: RECENT_FORM_GAMES }, () =>
      derived(21718162, "ATL", "DET", 90, 100),
    );
    const latestWin = derived(21718170, "ATL", "BOS", 110, 100);
    const seasonGames = [...losses, latestWin];
    // ATL : 11 matchs terminés, la forme ne garde que la victoire récente et 9 défaites.
    // DET : 10 victoires à l'extérieur, toutes dans sa forme.
    expect(buildAdvicePrompt(upcoming, seasonGames)).toEqual(
      [
        "Atlanta Hawks (domicile) contre Detroit Pistons (extérieur).",
        `Atlanta Hawks : 1 victoires et ${String(RECENT_FORM_GAMES - 1)} défaites sur les ${String(RECENT_FORM_GAMES)} derniers matchs, 1-${String(RECENT_FORM_GAMES)} à domicile.`,
        `Detroit Pistons : ${String(RECENT_FORM_GAMES)} victoires et 0 défaites sur les ${String(RECENT_FORM_GAMES)} derniers matchs, ${String(RECENT_FORM_GAMES)}-0 à l'extérieur.`,
        `Confrontations cette saison : Atlanta Hawks 0-${String(RECENT_FORM_GAMES)}.`,
      ].join("\n"),
    );
  });

  it("garde une fenêtre de 10 matchs, comme avant la constante", () => {
    expect(RECENT_FORM_GAMES).toBe(10);
  });
});
