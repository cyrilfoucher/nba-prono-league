import type { Game } from "../games/types";
import { getWinner } from "../games/winner";

// Résultat d'un match pour une équipe : null si le match n'est pas terminé ou si elle n'y a pas joué.
export function getTeamResult(game: Game, teamId: number): "win" | "loss" | null {
  const winner = getWinner(game);
  if (winner === null) {
    return null;
  }
  if (game.homeTeam.id === teamId) {
    if (winner === "home") {
      return "win";
    }
    return "loss";
  }
  if (game.visitorTeam.id === teamId) {
    if (winner === "visitor") {
      return "win";
    }
    return "loss";
  }
  return null;
}

export interface TeamRecord {
  wins: number;
  losses: number;
}

// Victoires et défaites d'une équipe sur une liste de matchs ; les matchs non terminés ne comptent pas.
export function getRecord(games: Game[], teamId: number): TeamRecord {
  const wins = games.filter((game) => getTeamResult(game, teamId) === "win").length;
  const losses = games.filter((game) => getTeamResult(game, teamId) === "loss").length;
  return { wins, losses };
}

// Bilan des `count` derniers matchs terminés d'une équipe, du plus récent au plus ancien.
export function getRecentForm(games: Game[], teamId: number, count: number): TeamRecord {
  const teamGames = games.filter((game) => getTeamResult(game, teamId) !== null);
  teamGames.sort((a, b) => b.startsAt.getTime() - a.startsAt.getTime());
  const recentGames = teamGames.slice(0, count);
  return getRecord(recentGames, teamId);
}

// Bilan d'une équipe à domicile et à l'extérieur, sur tous ses matchs terminés de la liste.
export function getHomeAwayRecord(
  games: Game[],
  teamId: number,
): { home: TeamRecord; away: TeamRecord } {
  const homeGames = games.filter((game) => game.homeTeam.id === teamId);
  const awayGames = games.filter((game) => game.visitorTeam.id === teamId);
  return { home: getRecord(homeGames, teamId), away: getRecord(awayGames, teamId) };
}

// Bilan d'une équipe contre un adversaire précis, quel que soit le terrain.
export function getHeadToHead(games: Game[], teamId: number, opponentId: number): TeamRecord {
  const headToHeadGames = games.filter(
    (game) =>
      (game.homeTeam.id === teamId && game.visitorTeam.id === opponentId) ||
      (game.homeTeam.id === opponentId && game.visitorTeam.id === teamId),
  );
  return getRecord(headToHeadGames, teamId);
}

// Nombre de matchs pris en compte pour la forme récente, partagé par le conseiller et l'assistant.
export const RECENT_FORM_GAMES = 10;

// Texte envoyé à l'IA : uniquement des statistiques calculées ici, pour qu'elle n'invente aucun chiffre.
export function buildAdvicePrompt(game: Game, seasonGames: Game[]): string {
  const homeForm = getRecentForm(seasonGames, game.homeTeam.id, RECENT_FORM_GAMES);
  const visitorForm = getRecentForm(seasonGames, game.visitorTeam.id, RECENT_FORM_GAMES);
  const homeRecord = getHomeAwayRecord(seasonGames, game.homeTeam.id);
  const visitorRecord = getHomeAwayRecord(seasonGames, game.visitorTeam.id);
  const headToHead = getHeadToHead(seasonGames, game.homeTeam.id, game.visitorTeam.id);
  const lines = [
    `${game.homeTeam.name} (domicile) contre ${game.visitorTeam.name} (extérieur).`,
    `${game.homeTeam.name} : ${homeForm.wins} victoires et ${homeForm.losses} défaites sur les ${RECENT_FORM_GAMES} derniers matchs, ${homeRecord.home.wins}-${homeRecord.home.losses} à domicile.`,
    `${game.visitorTeam.name} : ${visitorForm.wins} victoires et ${visitorForm.losses} défaites sur les ${RECENT_FORM_GAMES} derniers matchs, ${visitorRecord.away.wins}-${visitorRecord.away.losses} à l'extérieur.`,
    `Confrontations cette saison : ${game.homeTeam.name} ${headToHead.wins}-${headToHead.losses}.`,
  ];
  return lines.join("\n");
}
