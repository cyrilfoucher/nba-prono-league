// Format du flux renvoyé par /api/assistant : une ligne JSON par événement (NDJSON).
// Partagé avec la page : ce fichier ne doit rien importer du serveur.
export type AssistantStreamEvent =
  // Un morceau de la réponse, à ajouter à la suite du texte déjà reçu.
  | { type: "text"; text: string }
  // L'assistant consulte un outil : de quoi afficher un état d'attente.
  | { type: "tool"; name: AssistantToolName }
  | { type: "error"; message: string }
  | { type: "done" };

export const ASSISTANT_TOOL_NAMES = [
  "games_of_day",
  "league_ranking",
  "team_stats",
  "standings",
  "my_leagues",
  "teams",
] as const;

export type AssistantToolName = (typeof ASSISTANT_TOOL_NAMES)[number];

// Le nom vient de l'IA : un nom inconnu n'est pas transmis au navigateur.
export function isAssistantToolName(name: string): name is AssistantToolName {
  return ASSISTANT_TOOL_NAMES.some((toolName) => toolName === name);
}
