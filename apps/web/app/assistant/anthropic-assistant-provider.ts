import Anthropic from "@anthropic-ai/sdk";

import type { AssistantProvider, AssistantTurn } from "./assistant-provider";

export const ASSISTANT_MODEL = "claude-haiku-5-5";

const MAX_TOKENS = 1500;

// Une question compte jusqu'à 6 tours : chaque requête est bornée, et la route ajoute une limite
// globale sous ses 60 s.
const REQUEST_TIMEOUT_MS = 20_000;
const SDK_MAX_RETRIES = 1;

function toStopReason(reason: Anthropic.StopReason | null): AssistantTurn["stopReason"] {
  switch (reason) {
    case "tool_use":
      return "tool_use";
    case "max_tokens":
    case "model_context_window_exceeded":
      return "max_tokens";
    case "refusal":
      return "refusal";
    default:
      return "end";
  }
}

export function createAnthropicAssistantProvider(apiKey: string): AssistantProvider {
  const client = new Anthropic({
    apiKey,
    timeout: REQUEST_TIMEOUT_MS,
    maxRetries: SDK_MAX_RETRIES,
  });
  return {
    model: ASSISTANT_MODEL,
    startConversation({ system, messages, tools, signal }) {
      // Format d'Anthropic : les tours de l'IA sont renvoyés tels quels, outils compris.
      const history: Anthropic.MessageParam[] = messages.map((message) => ({
        role: message.role,
        content: message.content,
      }));
      const anthropicTools: Anthropic.Tool[] = tools.map((tool) => ({
        name: tool.name,
        description: tool.description,
        input_schema: { ...tool.inputSchema, type: "object" },
      }));
      return {
        async next({ toolResults, allowTools }, onText) {
          if (toolResults.length > 0) {
            history.push({
              role: "user",
              content: toolResults.map((result) => ({
                type: "tool_result",
                tool_use_id: result.toolCallId,
                content: result.content,
                is_error: result.isError,
              })),
            });
          }
          const stream = client.messages.stream(
            {
              model: ASSISTANT_MODEL,
              max_tokens: MAX_TOKENS,
              system,
              messages: history,
              tools: anthropicTools,
              // Limite d'appels atteinte : l'IA doit répondre avec ce qu'elle a déjà.
              tool_choice: allowTools ? { type: "auto" } : { type: "none" },
              output_config: { effort: "low" },
            },
            { signal },
          );
          stream.on("text", (text) => {
            onText(text);
          });
          const response = await stream.finalMessage();
          history.push({ role: "assistant", content: response.content });
          return {
            stopReason: toStopReason(response.stop_reason),
            toolCalls: response.content
              .filter((block) => block.type === "tool_use")
              .map((block) => ({ id: block.id, name: block.name, input: block.input })),
          };
        },
      };
    },
  };
}
