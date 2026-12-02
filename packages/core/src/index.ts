// API publique de @repo/core.
export { fetchGamesByDates } from "./balldontlie/client";
export {
  getAvailableDays,
  getCurrentParisDay,
  getParisDayRange,
  isAvailableDay,
  isValidDate,
  REGULAR_SEASON_END,
  SEASON_START,
  shiftDay,
} from "./games/day";
export type { Conference, Game, GameStatus, Team } from "./games/types";
export { getWinner, type GameSide } from "./games/winner";
export { getCollectDates, getCurrentNewYorkDay, getDatesBetween } from "./games/collect-dates";
export { getStandings, type Standing } from "./games/standings";
export {
  changePasswordSchema,
  signUpSchema,
  type ChangePasswordInput,
  type SignUpInput,
} from "./accounts/validation";
export { leagueSchema, type LeagueInput } from "./leagues/validation";
export {
  generateInviteCode,
  INVITE_CODE_ALPHABET,
  INVITE_CODE_LENGTH,
  normalizeInviteCode,
} from "./leagues/invite-code";
export { getJoinLeagueError, MAX_LEAGUE_MEMBERS, type JoinLeagueError } from "./leagues/membership";
export {
  getPredictionResult,
  isPredictionOpen,
  type PredictionResult,
  type PredictionResultGame,
} from "./predictions/rules";
export {
  getLeagueRanking,
  type RankingEntry,
  type RankingGame,
  type RankingMember,
  type RankingPrediction,
} from "./predictions/ranking";
export {
  getPredictionStats,
  type PredictionStats,
  type StatsPrediction,
} from "./predictions/stats";
