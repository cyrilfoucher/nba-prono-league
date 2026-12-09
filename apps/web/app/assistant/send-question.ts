import type { AssistantMessage } from "@repo/core";
import { z } from "zod";

import { parseStreamEvent } from "./parse-stream-event";
import { readNdjsonLines } from "./read-ndjson";
import type { AssistantStreamEvent } from "./stream-events";

export const GENERIC_ASSISTANT_ERROR =
  "L'assistant n'a pas pu répondre. Nouvel essai possible dans un instant.";

export const SESSION_EXPIRED_MESSAGE = "Session expirée.";

export interface AssistantError {
  message: string;
  sessionExpired: boolean;
}

export type SendQuestionResult =
  { ok: true; events: AsyncGenerator<AssistantStreamEvent> } | { ok: false; error: AssistantError };

const errorBodySchema = z.object({ error: z.string().min(1) });

// Seuls les messages de 400 (question invalide) et 429 (limite du jour) parlent au joueur.
async function readServerMessage(response: Response): Promise<string> {
  try {
    const parsed = errorBodySchema.safeParse(await response.json());
    return parsed.success ? parsed.data.error : GENERIC_ASSISTANT_ERROR;
  } catch {
    return GENERIC_ASSISTANT_ERROR;
  }
}

async function* readEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<AssistantStreamEvent> {
  for await (const line of readNdjsonLines(body)) {
    yield parseStreamEvent(line) ?? { type: "error", message: GENERIC_ASSISTANT_ERROR };
  }
}

// Un échec réseau rejette la promesse : l'appelant le traite comme une erreur générique.
export async function sendQuestion(
  question: string,
  history: AssistantMessage[],
  signal: AbortSignal,
): Promise<SendQuestionResult> {
  const response = await fetch("/api/assistant", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question, history }),
    signal,
  });

  if (response.status === 401) {
    return { ok: false, error: { message: SESSION_EXPIRED_MESSAGE, sessionExpired: true } };
  }
  if (response.status === 400 || response.status === 429) {
    return {
      ok: false,
      error: { message: await readServerMessage(response), sessionExpired: false },
    };
  }
  if (!response.ok || response.body === null) {
    return { ok: false, error: { message: GENERIC_ASSISTANT_ERROR, sessionExpired: false } };
  }
  return { ok: true, events: readEvents(response.body) };
}
