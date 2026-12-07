import { MAX_LEAGUE_MEMBERS, type JoinLeagueError } from "@repo/core";

// « demo-league » : la ligue de démo est réservée aux comptes de démo (ADR 0009).
export type JoinLeagueFailure = JoinLeagueError | "league-not-found" | "demo-league";

const JOIN_LEAGUE_MESSAGES: Record<JoinLeagueFailure, string> = {
  "already-member": "Déjà membre de cette ligue.",
  "league-full": `Cette ligue est complète (${String(MAX_LEAGUE_MEMBERS)} membres maximum).`,
  "league-not-found": "Aucune ligue ne correspond à ce pseudo et à ce code.",
  "demo-league": "La ligue de démo est réservée aux comptes de démo.",
};

export function getJoinLeagueErrorMessage(error: JoinLeagueFailure): string {
  return JOIN_LEAGUE_MESSAGES[error];
}

export const INVALID_LEAGUE_NAME_MESSAGE = "Ce nom de ligue n'est pas valide.";
