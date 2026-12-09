import {
  ASSISTANT_HISTORY_INPUT_MAX_MESSAGES,
  ASSISTANT_MESSAGE_MAX_LENGTH,
  ASSISTANT_QUESTION_MAX_LENGTH,
  assistantHistorySchema,
  assistantQuestionSchema,
  getCurrentParisDay,
} from "@repo/core";
import { prisma } from "@repo/db";
import { z } from "zod";

import { getCurrentUser } from "../../accounts/session";
import { createAnthropicAssistantProvider } from "../../assistant/anthropic-assistant-provider";
import { consumeDailyQuestion } from "../../assistant/daily-limit";
import { runAssistant, type RunAssistantResult } from "../../assistant/run-assistant";
import { isAssistantToolName, type AssistantStreamEvent } from "../../assistant/stream-events";
import { buildAssistantSystemPrompt } from "../../assistant/system-prompt";
import { createAssistantToolbox } from "../../assistant/tools";
import { describeError } from "../../describe-error";
import { missingEnvResponse, readEnv } from "../protected-route";
import { readLimitedBody } from "../read-limited-body";

export const maxDuration = 60;

// Limite globale d'une question, sous les 60 s de la route : au-delà, la réponse est abandonnée.
const ANSWER_TIMEOUT_MS = 55_000;

// Taille maximale du corps, tirée des limites de core : le plus long historique accepté plus la
// question, avec 20 % de marge pour l'encodage (une lettre accentuée occupe 2 octets) et les
// échappements JSON, et 100 octets par message pour {"role":…,"content":…}. Environ 75 Ko.
const MAX_CONTENT_CHARS =
  ASSISTANT_HISTORY_INPUT_MAX_MESSAGES * ASSISTANT_MESSAGE_MAX_LENGTH +
  ASSISTANT_QUESTION_MAX_LENGTH;
const JSON_OVERHEAD_PER_MESSAGE = 100;
const ASSISTANT_MAX_BODY_BYTES =
  Math.ceil(MAX_CONTENT_CHARS * 1.2) +
  (ASSISTANT_HISTORY_INPUT_MAX_MESSAGES + 1) * JSON_OVERHEAD_PER_MESSAGE;

const requestSchema = z.object({
  question: assistantQuestionSchema,
  history: assistantHistorySchema,
});

const GENERIC_ERROR = "L'assistant n'a pas pu répondre. Nouvel essai possible dans un instant.";

const ERROR_MESSAGES: Record<Extract<RunAssistantResult, { ok: false }>["error"], string> = {
  refused: "L'assistant ne peut pas répondre à cette question.",
  truncated: "La réponse était trop longue et a été coupée.",
  "too-many-turns": GENERIC_ERROR,
};

function errorResponse(message: string, status: number): Response {
  return Response.json({ error: message }, { status });
}

// Un autre site ne peut pas envoyer de JSON sans l'accord du navigateur (requête préalable CORS) :
// exiger ce type protège la route, qui s'appuie sur le cookie de session, contre le CSRF.
function isJsonRequest(request: Request): boolean {
  const contentType = request.headers.get("content-type") ?? "";
  return contentType.split(";")[0]?.trim().toLowerCase() === "application/json";
}

export async function POST(request: Request): Promise<Response> {
  const user = await getCurrentUser();
  if (user === null) {
    return errorResponse("Connexion requise.", 401);
  }
  if (!isJsonRequest(request)) {
    return errorResponse("Le corps de la requête doit être du JSON.", 415);
  }

  // Lu avec une limite réelle avant toute analyse : un corps géant n'est jamais chargé en entier.
  const read = await readLimitedBody(request, ASSISTANT_MAX_BODY_BYTES);
  if (!read.ok) {
    return read.error === "too-large"
      ? errorResponse("La requête est trop volumineuse.", 413)
      : errorResponse("Le corps de la requête n'a pas pu être lu.", 400);
  }
  let body: unknown;
  try {
    body = JSON.parse(read.text);
  } catch {
    return errorResponse("Le corps de la requête n'est pas un JSON valide.", 400);
  }
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return errorResponse(parsed.error.issues[0]?.message ?? "Requête invalide.", 400);
  }

  // Vérifiée avant le compteur : une erreur de configuration ne coûte pas de question au joueur.
  const apiKey = readEnv("ANTHROPIC_API_KEY");
  if (apiKey === null) {
    return missingEnvResponse("ANTHROPIC_API_KEY");
  }

  const now = new Date();
  const today = getCurrentParisDay(now);
  let limitMessage: string | null;
  try {
    limitMessage = await consumeDailyQuestion(prisma, user, today);
  } catch (error) {
    console.error("Échec du compteur de questions de l'assistant", describeError(error));
    return errorResponse(GENERIC_ERROR, 500);
  }
  if (limitMessage !== null) {
    return errorResponse(limitMessage, 429);
  }

  const provider = createAnthropicAssistantProvider(apiKey);
  const toolbox = createAssistantToolbox(prisma, { userId: user.id, now, today });
  // Arrêtée si le navigateur se déconnecte ou si la limite globale est dépassée : plus rien n'est facturé.
  const cancel = new AbortController();
  const signal = AbortSignal.any([
    request.signal,
    cancel.signal,
    AbortSignal.timeout(ANSWER_TIMEOUT_MS),
  ]);
  const encoder = new TextEncoder();
  let closed = false;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: AssistantStreamEvent) => {
        if (closed) {
          return;
        }
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        } catch {
          // Flux déjà fermé côté navigateur : la suite de la réponse est perdue, sans erreur.
          closed = true;
        }
      };
      try {
        const result = await runAssistant(
          provider,
          toolbox,
          {
            system: buildAssistantSystemPrompt(today),
            question: parsed.data.question,
            history: parsed.data.history,
            signal,
          },
          {
            onText: (text) => {
              send({ type: "text", text });
            },
            onToolCall: (name) => {
              if (isAssistantToolName(name)) {
                send({ type: "tool", name });
              }
            },
          },
        );
        send(
          result.ok ? { type: "done" } : { type: "error", message: ERROR_MESSAGES[result.error] },
        );
      } catch (error) {
        console.error("Échec de l'assistant", describeError(error));
        send({ type: "error", message: GENERIC_ERROR });
      } finally {
        if (!closed) {
          closed = true;
          controller.close();
        }
      }
    },
    cancel() {
      closed = true;
      cancel.abort();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
