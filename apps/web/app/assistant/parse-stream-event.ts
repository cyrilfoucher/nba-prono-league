import { z } from "zod";

import { ASSISTANT_TOOL_NAMES, type AssistantStreamEvent } from "./stream-events";

const streamEventSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("text"), text: z.string() }),
  z.object({ type: z.literal("tool"), name: z.enum(ASSISTANT_TOOL_NAMES) }),
  z.object({ type: z.literal("error"), message: z.string() }),
  z.object({ type: z.literal("done") }),
]);

// Renvoie null pour une ligne illisible : la page la traite comme une erreur.
export function parseStreamEvent(line: string): AssistantStreamEvent | null {
  let value: unknown;
  try {
    value = JSON.parse(line);
  } catch {
    return null;
  }
  const parsed = streamEventSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}
