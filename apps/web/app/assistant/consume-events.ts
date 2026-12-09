import { GENERIC_ASSISTANT_ERROR } from "./send-question";
import type { AssistantStreamEvent, AssistantToolName } from "./stream-events";

interface ConsumeCallbacks {
  onText: (text: string) => void;
  onTool: (name: AssistantToolName) => void;
}

export type ConsumeResult = { ok: true } | { ok: false; message: string };

// Suit les événements jusqu'à « done » ou « error ». Un flux qui s'arrête avant est une
// réponse interrompue (coupure réseau, délai dépassé côté serveur).
export async function consumeEvents(
  events: AsyncIterable<AssistantStreamEvent>,
  { onText, onTool }: ConsumeCallbacks,
): Promise<ConsumeResult> {
  for await (const event of events) {
    switch (event.type) {
      case "text":
        onText(event.text);
        break;
      case "tool":
        onTool(event.name);
        break;
      case "error":
        return { ok: false, message: event.message };
      case "done":
        return { ok: true };
    }
  }
  return { ok: false, message: GENERIC_ASSISTANT_ERROR };
}
