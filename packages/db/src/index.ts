export { prisma } from "./client";
export type { PrismaClient } from "./generated/prisma/client";
export { getFinalGamesOfSeason, getGamesOfDay, saveGames } from "./games";
export {
  getFinalPredictionsOfUsers,
  getPredictionsOfUser,
  savePrediction,
  type FinalPredictions,
  type SavePredictionResult,
  type UserPrediction,
} from "./predictions";
export { consumeRateLimit, type RateLimitResult } from "./rate-limit";
export {
  createLeague,
  getLeagueByInviteCode,
  getLeagueForMember,
  getLeaguesOfUser,
  joinLeague,
  type JoinLeagueResult,
  type LeagueDetail,
  type LeagueInvitation,
  type LeagueMemberView,
  type LeagueSummary,
} from "./leagues";
