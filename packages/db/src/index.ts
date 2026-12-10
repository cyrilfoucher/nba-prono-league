export { prisma } from "./client";
export type { PrismaClient } from "./generated/prisma/client";
export { getGamesNeedingAdvice, saveGameAdvice } from "./advice";
export { countAssistantQuestion } from "./assistant-usage";
export {
  createBet,
  getBetRanking,
  getBetsOfLeague,
  joinBet,
  leaveBet,
  type BetAccessError,
  type BetParticipantView,
  type BetView,
  type CreateBetResult,
  type JoinBetResult,
  type LeaveBetResult,
} from "./bets";
export {
  DemoAccountConflictError,
  resetDemo,
  type ResetDemoInput,
  type ResetDemoResult,
} from "./demo";
export { getLeagueWithoutUser, getUserIdByUsername, type LeagueWithoutUser } from "./evaluation";
export { getFinalGamesOfSeason, getGamesOfDay, saveGames, type GameOfDay } from "./games";
export {
  getFinalPredictionsOfUsers,
  getPredictionHistoryOfUser,
  getPredictionsOfUser,
  getSeasonPredictionsOfUser,
  savePrediction,
  type FinalPredictions,
  type PredictionHistoryOptions,
  type PredictionHistoryPage,
  type SavePredictionResult,
  type SeasonPrediction,
  type UserPrediction,
} from "./predictions";
export { getProfileOfUser, type UserProfile } from "./profile";
export { consumeRateLimit, type RateLimitResult } from "./rate-limit";
export { getTeam, getTeams } from "./teams";
export {
  createLeague,
  getLeagueForMember,
  getLeagueInvitation,
  getMemberPredictionsInLeague,
  getLeaguesOfUser,
  getLeagueStandingsOfUser,
  joinLeague,
  type JoinLeagueResult,
  type LeagueDetail,
  type LeagueInvitation,
  type LeagueMemberView,
  type LeagueStandingsData,
  type LeagueStandingsLeague,
  type LeagueSummary,
  type MemberPrediction,
  type MemberPredictions,
  type MemberPredictionsOptions,
} from "./leagues";
