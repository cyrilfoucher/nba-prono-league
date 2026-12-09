import {
  ASSISTANT_MAX_TOOL_CALLS,
  canCallTool,
  trimConversation,
  type AssistantMessage,
} from "@repo/core";

import type { AssistantProvider, AssistantToolResult } from "./assistant-provider";
import type { AssistantToolbox } from "./tools";

export interface RunAssistantInput {
  system: string;
  question: string;
  history: AssistantMessage[];
  signal: AbortSignal;
}

export interface RunAssistantEvents {
  onText: (text: string) => void;
  onToolCall: (name: string) => void;
}

export type RunAssistantResult =
  { ok: true } | { ok: false; error: "refused" | "truncated" | "too-many-turns" };

const TOOL_LIMIT_ERROR = JSON.stringify({
  error: "Limite d'appels d'outils atteinte : réponds avec les informations déjà obtenues.",
});

// Boucle d'agent : l'IA demande des outils, on les exécute et on lui renvoie les résultats,
// jusqu'à ce qu'elle réponde. canCallTool borne le nombre d'appels par question.
export async function runAssistant(
  provider: AssistantProvider,
  toolbox: AssistantToolbox,
  input: RunAssistantInput,
  events: RunAssistantEvents,
): Promise<RunAssistantResult> {
  const conversation = provider.startConversation({
    system: input.system,
    messages: [...trimConversation(input.history), { role: "user", content: input.question }],
    tools: toolbox.definitions,
    signal: input.signal,
  });

  let toolCallsCount = 0;
  let toolResults: AssistantToolResult[] = [];
  // Filet de sécurité : sans appel d'outil autorisé, l'IA doit répondre au tour suivant.
  for (let turn = 0; turn <= ASSISTANT_MAX_TOOL_CALLS; turn++) {
    const result = await conversation.next(
      { toolResults, allowTools: canCallTool(toolCallsCount) },
      events.onText,
    );
    if (result.stopReason === "refusal") {
      return { ok: false, error: "refused" };
    }
    if (result.stopReason === "max_tokens") {
      return { ok: false, error: "truncated" };
    }
    if (result.toolCalls.length === 0) {
      return { ok: true };
    }

    toolResults = [];
    for (const call of result.toolCalls) {
      if (!canCallTool(toolCallsCount)) {
        toolResults.push({ toolCallId: call.id, content: TOOL_LIMIT_ERROR, isError: true });
        continue;
      }
      toolCallsCount++;
      events.onToolCall(call.name);
      const execution = await toolbox.execute(call.name, call.input);
      toolResults.push({ toolCallId: call.id, ...execution });
    }
  }
  return { ok: false, error: "too-many-turns" };
}
