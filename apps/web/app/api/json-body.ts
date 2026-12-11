import { readLimitedBody } from "./read-limited-body";

// Lecture commune du corps JSON des routes appelées par le site et par l'appli mobile.

export type JsonBodyResult =
  | { ok: true; body: unknown }
  | { ok: false; error: "not-json" | "too-large" | "unreadable" | "invalid-json" };

const JSON_BODY_ERRORS: Record<
  Extract<JsonBodyResult, { ok: false }>["error"],
  { status: number; message: string }
> = {
  "not-json": { status: 415, message: "Le corps de la requête doit être du JSON." },
  "too-large": { status: 413, message: "La requête est trop volumineuse." },
  unreadable: { status: 400, message: "Le corps de la requête n'a pas pu être lu." },
  "invalid-json": { status: 400, message: "Le corps de la requête n'est pas un JSON valide." },
};

export function errorResponse(message: string, status: number): Response {
  return Response.json({ error: message }, { status });
}

// Un autre site ne peut pas envoyer de JSON sans l'accord du navigateur (requête préalable CORS) :
// exiger ce type protège les routes qui s'appuient sur le cookie de session contre le CSRF.
export function isJsonRequest(request: Request): boolean {
  const contentType = request.headers.get("content-type") ?? "";
  return contentType.split(";")[0]?.trim().toLowerCase() === "application/json";
}

// Lu avec une limite réelle avant toute analyse : un corps géant n'est jamais chargé en entier.
export async function readJsonBody(request: Request, maxBytes: number): Promise<JsonBodyResult> {
  if (!isJsonRequest(request)) {
    return { ok: false, error: "not-json" };
  }
  const read = await readLimitedBody(request, maxBytes);
  if (!read.ok) {
    return read;
  }
  try {
    const body: unknown = JSON.parse(read.text);
    return { ok: true, body };
  } catch {
    return { ok: false, error: "invalid-json" };
  }
}

export function jsonBodyErrorResponse(
  error: Extract<JsonBodyResult, { ok: false }>["error"],
): Response {
  const { status, message } = JSON_BODY_ERRORS[error];
  return errorResponse(message, status);
}
