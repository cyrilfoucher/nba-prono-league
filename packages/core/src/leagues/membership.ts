export const MAX_LEAGUE_MEMBERS = 50;

export type JoinLeagueError = "already-member" | "league-full";

export function getJoinLeagueError(
  memberCount: number,
  isAlreadyMember: boolean,
): JoinLeagueError | null {
  if (isAlreadyMember) {
    return "already-member";
  }
  if (memberCount >= MAX_LEAGUE_MEMBERS) {
    return "league-full";
  }
  return null;
}
