import type { AssistantToolName } from "./stream-events";

export const TOOL_LABELS: Record<AssistantToolName, string> = {
  games_of_day: "Consultation des matchs…",
  league_ranking: "Consultation du classement…",
  team_stats: "Consultation des statistiques de l'équipe…",
  standings: "Consultation du classement NBA…",
  my_leagues: "Consultation des ligues…",
  teams: "Recherche de l'équipe…",
};

export const THINKING_LABEL = "L'assistant réfléchit…";
