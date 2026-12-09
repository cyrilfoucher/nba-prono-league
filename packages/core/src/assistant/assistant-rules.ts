import { z } from "zod";

export const ASSISTANT_QUESTION_MAX_LENGTH = 500;

// Question posée à l'assistant : validée avant tout appel à l'IA, pour refuser le vide et limiter le coût.
export const assistantQuestionSchema = z
  .string()
  .trim()
  .min(1, "La question est vide")
  .max(
    ASSISTANT_QUESTION_MAX_LENGTH,
    `La question ne peut pas dépasser ${ASSISTANT_QUESTION_MAX_LENGTH} caractères`,
  );

// Paramètres envoyés par l'IA pour l'outil « matchs du jour » : on ne leur fait pas confiance, ils sont validés avant toute requête.
export const gamesOfDayToolInputSchema = z.object({
  date: z.iso.date("La date doit être au format AAAA-MM-JJ"),
});

export type GamesOfDayToolInput = z.infer<typeof gamesOfDayToolInputSchema>;

// Paramètres de l'outil « classement d'une ligue » : le format est vérifié ici, l'appartenance du joueur à la ligue côté serveur.
export const leagueRankingToolInputSchema = z.object({
  leagueId: z.cuid("Identifiant de ligue invalide"),
});

export type LeagueRankingToolInput = z.infer<typeof leagueRankingToolInputSchema>;

// Paramètres de l'outil « statistiques d'une équipe » : l'identifiant vient de l'API des matchs, c'est un entier positif.
export const teamStatsToolInputSchema = z.object({
  teamId: z
    .int32("L'identifiant d'équipe doit être un entier de 32 bits")
    .positive("L'identifiant d'équipe doit être positif"),
});

export type TeamStatsToolInput = z.infer<typeof teamStatsToolInputSchema>;

export const ASSISTANT_MESSAGE_MAX_LENGTH = 2000;

// Un message de l'historique, renvoyé par le navigateur à chaque question : on le valide comme toute donnée venant du client.
export const assistantMessageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z
    .string()
    .trim()
    .min(1, "Le message est vide")
    .max(
      ASSISTANT_MESSAGE_MAX_LENGTH,
      `Le message ne doit pas dépasser ${ASSISTANT_MESSAGE_MAX_LENGTH} caractères`,
    ),
});

export type AssistantMessage = z.infer<typeof assistantMessageSchema>;

// Historique reçu du navigateur : borné pour ne pas valider des milliers de messages avant la coupe de trimConversation.
export const ASSISTANT_HISTORY_INPUT_MAX_MESSAGES = 30;

export const assistantHistorySchema = z
  .array(assistantMessageSchema)
  .max(
    ASSISTANT_HISTORY_INPUT_MAX_MESSAGES,
    `L'historique contient au plus ${ASSISTANT_HISTORY_INPUT_MAX_MESSAGES} messages`,
  );

export const ASSISTANT_HISTORY_MAX_MESSAGES = 10;

// Chaque message envoyé à l'IA est facturé : on ne garde que les derniers échanges, suffisants pour le contexte.
export function trimConversation(messages: AssistantMessage[]): AssistantMessage[] {
  const trimmed = messages.slice(-ASSISTANT_HISTORY_MAX_MESSAGES);
  // L'API refuse une conversation qui commence par une réponse de l'IA : on coupe tout ce qui précède le premier message du joueur.
  const firstUserIndex = trimmed.findIndex((message) => message.role === "user");
  if (firstUserIndex === -1) {
    return [];
  }
  return trimmed.slice(firstUserIndex);
}

export const ASSISTANT_MAX_TOOL_CALLS = 5;

// Chaque tour de la boucle d'agent est facturé : au-delà de cette limite, l'IA doit répondre avec ce qu'elle a déjà.
export function canCallTool(toolCallsCount: number): boolean {
  return toolCallsCount < ASSISTANT_MAX_TOOL_CALLS;
}

export const ASSISTANT_DAILY_QUESTION_LIMIT = 20;

// Le compte de démo est partagé par tous les recruteurs : une limite commune plus haute, qui plafonne quand même le coût.
export const ASSISTANT_DEMO_DAILY_QUESTION_LIMIT = 50;

// Plafond de questions par jour : la limite est reçue en paramètre, car le compte de démo n'a pas la même que les joueurs.
export function hasReachedDailyQuestionLimit(questionsToday: number, limit: number): boolean {
  return questionsToday >= limit;
}

// Outil « mes ligues » : aucun paramètre, le joueur vient de la session. Strict pour refuser un identifiant glissé par l'IA.
export const myLeaguesToolInputSchema = z.strictObject({});

// Outil « équipes » : renvoie les 30 équipes et leur identifiant, pour que l'IA trouve celui d'une équipe à partir de son nom.
export const teamsToolInputSchema = z.strictObject({});

// Outil « classement NBA » : sans conférence, classement de toute la ligue ; avec une conférence, celui de l'Est ou de l'Ouest.
export const standingsToolInputSchema = z.strictObject({
  conference: z.enum(["East", "West"]).optional(),
});

export type StandingsToolInput = z.infer<typeof standingsToolInputSchema>;
