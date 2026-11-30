import { MAX_LEAGUE_MEMBERS, type JoinLeagueError } from "@repo/core";

export type JoinLeagueFailure = JoinLeagueError | "league-not-found";

const JOIN_LEAGUE_MESSAGES: Record<JoinLeagueFailure, string> = {
  "already-member": "Déjà membre de cette ligue.",
  "league-full": `Cette ligue est complète (${String(MAX_LEAGUE_MEMBERS)} membres maximum).`,
  "league-not-found": "Aucune ligue ne correspond à ce code d'invitation.",
};

export function getJoinLeagueErrorMessage(error: JoinLeagueFailure): string {
  return JOIN_LEAGUE_MESSAGES[error];
}

export const INVALID_LEAGUE_NAME_MESSAGE = "Ce nom de ligue n'est pas valide.";
