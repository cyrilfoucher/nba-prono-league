import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { consumeRateLimit, prisma, type RateLimitResult } from "@repo/db";

import { describeError } from "../../describe-error";
import { readClientIp } from "../client-ip";
import { readLimitedBody } from "../read-limited-body";
import { MCP_MAX_BODY_BYTES, MCP_RATE_LIMIT } from "./limits";
import { createMcpServer } from "./server";

// Même forme que les erreurs du SDK, pour qu'un client MCP sache les lire.
function jsonRpcError(
  status: number,
  code: number,
  message: string,
  headers?: Record<string, string>,
): Response {
  return Response.json(
    { jsonrpc: "2.0", error: { code, message }, id: null },
    { status, headers: { "Cache-Control": "no-store", ...headers } },
  );
}

// Sur Vercel, l'IP arrive toujours dans un en-tête : son absence en production est anormale,
// et un compteur commun bloquerait tout le monde en même temps.
function readRateLimitKey(headers: Headers): string | null {
  const ip = readClientIp(headers);
  if (ip !== null) {
    return `rl:ip:${ip}:mcp`;
  }
  return process.env.NODE_ENV === "production" ? null : "rl:ip:local:mcp";
}

function methodNotAllowed(): Response {
  return jsonRpcError(405, -32000, "Méthode non autorisée : seul POST est accepté.", {
    Allow: "POST",
  });
}

export function GET(): Response {
  return methodNotAllowed();
}

export function DELETE(): Response {
  return methodNotAllowed();
}

export async function POST(request: Request): Promise<Response> {
  const key = readRateLimitKey(request.headers);
  if (key === null) {
    return jsonRpcError(400, -32000, "Adresse IP introuvable.");
  }
  // Compté avant de lire le corps : une rafale de requêtes est arrêtée au plus tôt.
  let limit: RateLimitResult;
  try {
    limit = await consumeRateLimit(prisma, key, MCP_RATE_LIMIT.windowMs, MCP_RATE_LIMIT.max);
  } catch (error) {
    // Fermé en cas de panne (ADR 0007) : sans compteur, la requête ne passe pas.
    console.error("Échec du compteur du serveur MCP", describeError(error));
    return jsonRpcError(500, -32603, "Erreur interne.");
  }
  if (!limit.allowed) {
    return jsonRpcError(429, -32000, "Trop de requêtes. Nouvel essai possible plus tard.", {
      "Retry-After": String(limit.retryAfterSeconds),
    });
  }

  const read = await readLimitedBody(request, MCP_MAX_BODY_BYTES);
  if (!read.ok) {
    return read.error === "too-large"
      ? jsonRpcError(413, -32000, "La requête est trop volumineuse.")
      : jsonRpcError(400, -32000, "Le corps de la requête n'a pas pu être lu.");
  }
  let body: unknown;
  try {
    body = JSON.parse(read.text);
  } catch {
    return jsonRpcError(400, -32700, "Le corps de la requête n'est pas un JSON valide.");
  }
  // Le SDK exécuterait les messages d'une liste en parallèle, hors de la limite par IP ;
  // les listes ont d'ailleurs été retirées du protocole (version 2025-06-18).
  if (Array.isArray(body)) {
    return jsonRpcError(400, -32600, "Les listes de messages ne sont pas acceptées.");
  }

  // Sans état : pas de session MCP, et une réponse JSON plutôt qu'un flux SSE.
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  const server = createMcpServer(prisma);
  try {
    await server.connect(transport);
    // Le corps, déjà lu avec sa limite, est transmis tel quel : le transport ne le relit pas.
    return await transport.handleRequest(request, { parsedBody: body });
  } finally {
    await server.close();
  }
}
