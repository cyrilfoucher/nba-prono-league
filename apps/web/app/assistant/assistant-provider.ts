import type { AssistantMessage } from "@repo/core";

// Seul point de contact avec le fournisseur d'IA pour l'assistant : la boucle d'agent ne connaît
// que ces types, jamais ceux du SDK (même principe que AdviceProvider, voir docs/decisions/0010).

export interface AssistantToolDefinition {
  name: string;
  description: string;
  // Schéma JSON des paramètres, tiré du schéma Zod de l'outil.
  inputSchema: Record<string, unknown>;
}

export interface AssistantToolCall {
  id: string;
  name: string;
  // Paramètres choisis par l'IA : non vérifiés, ils passent par le schéma de l'outil.
  input: unknown;
}

export interface AssistantToolResult {
  toolCallId: string;
  content: string;
  isError: boolean;
}

export interface AssistantTurn {
  // "end" : réponse terminée. "tool_use" : l'IA attend les résultats de toolCalls.
  stopReason: "end" | "tool_use" | "max_tokens" | "refusal";
  toolCalls: AssistantToolCall[];
}

export interface AssistantConversation {
  // Un tour de l'IA. Le premier sans résultat, les suivants avec les résultats des outils demandés
  // au tour précédent. allowTools faux : l'IA doit répondre sans appeler d'outil.
  next(
    input: { toolResults: AssistantToolResult[]; allowTools: boolean },
    onText: (text: string) => void,
  ): Promise<AssistantTurn>;
}

export interface AssistantProvider {
  readonly model: string;
  // La conversation garde elle-même les messages au format du fournisseur, à renvoyer tels quels.
  startConversation(params: {
    system: string;
    messages: AssistantMessage[];
    tools: AssistantToolDefinition[];
    signal: AbortSignal;
  }): AssistantConversation;
}
