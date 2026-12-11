// API publique de @repo/core.
export { fetchGamesByDates } from "./balldontlie/client";
export {
  formatLongDay,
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
export {
  joinLeagueSchema,
  leagueSchema,
  type JoinLeagueInput,
  type LeagueInput,
} from "./leagues/validation";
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
  isPredictionVisible,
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
export {
  clampHistoryPage,
  DEFAULT_HISTORY_PAGE_SIZE,
  DEFAULT_HISTORY_RESULT_FILTER,
  DEFAULT_HISTORY_SORT,
  getHistoryPageCount,
  HISTORY_PAGE_SIZES,
  HISTORY_RESULT_FILTERS,
  HISTORY_SORTS,
  parseHistoryPage,
  parseHistoryPageSize,
  parseHistoryResultFilter,
  parseHistorySort,
  type HistoryPageSize,
  type HistoryResultFilter,
  type HistorySort,
} from "./predictions/history";
export { getDemoPick, getDemoScore, type DemoGame } from "./demo/picks";
export {
  BET_MAX_DAYS,
  BET_MIN_PARTICIPANTS,
  betSchema,
  getProvisionalBetLosers,
  getBetLosers,
  getBetStatus,
  isBetStartAllowed,
  type BetInput,
  type BetStatus,
} from "./leagues/bet";
export {
  getHeadToHead,
  getHomeAwayRecord,
  getRecentForm,
  getRecord,
  getTeamResult,
  buildAdvicePrompt,
  RECENT_FORM_GAMES,
  type TeamRecord,
} from "./advice/team-stats";
export { gameAdviceSchema, type GameAdvice } from "./advice/advice-schema";
export {
  ASSISTANT_DAILY_QUESTION_LIMIT,
  ASSISTANT_DEMO_DAILY_QUESTION_LIMIT,
  ASSISTANT_HISTORY_INPUT_MAX_MESSAGES,
  ASSISTANT_HISTORY_MAX_MESSAGES,
  ASSISTANT_MAX_TOOL_CALLS,
  ASSISTANT_MESSAGE_MAX_LENGTH,
  ASSISTANT_QUESTION_MAX_LENGTH,
  assistantHistorySchema,
  assistantMessageSchema,
  assistantQuestionSchema,
  canCallTool,
  gamesOfDayToolInputSchema,
  hasReachedDailyQuestionLimit,
  leagueRankingToolInputSchema,
  myLeaguesToolInputSchema,
  standingsToolInputSchema,
  teamStatsToolInputSchema,
  teamsToolInputSchema,
  trimConversation,
  type AssistantMessage,
  type GamesOfDayToolInput,
  type LeagueRankingToolInput,
  type StandingsToolInput,
  type TeamStatsToolInput,
} from "./assistant/assistant-rules";
export {
  checkEvalCase,
  countPassedCases,
  type AssistantEvalCase,
  type AssistantEvalRun,
} from "./assistant/evaluation";
export { predictionInputSchema, type PredictionInput } from "./predictions/prediction-schema";
