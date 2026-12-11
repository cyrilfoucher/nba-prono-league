/// <reference types="expo/types" />

import { notifySessionExpired } from "./session-expired";
import { clearSessionToken, readDeviceId, readSessionToken } from "./token-storage";

export type ApiRequest = {
  method?: "GET" | "POST";
  // Envoyé en JSON. Absent : pas de corps.
  body?: unknown;
  // false pour les routes de connexion : un ancien jeton n'a pas à y être envoyé.
  withSession?: boolean;
};

export class MissingApiUrlError extends Error {
  constructor() {
    super(
      "EXPO_PUBLIC_API_URL est absente : la définir dans apps/mobile/.env (voir .env.example).",
    );
    this.name = "MissingApiUrlError";
  }
}

// Expo remplace `process.env.EXPO_PUBLIC_API_URL` par sa valeur au build : l'accès doit rester
// écrit tel quel, sans déstructuration ni clé calculée.
export function readApiUrl(): string {
  const apiUrl = process.env.EXPO_PUBLIC_API_URL;
  if (!apiUrl) {
    throw new MissingApiUrlError();
  }
  return apiUrl.replace(/\/+$/, "");
}

// Appel au serveur. Une erreur réseau est rejetée telle quelle ; un statut d'erreur HTTP est
// renvoyé dans la réponse.
export async function apiFetch(path: string, request: ApiRequest = {}): Promise<Response> {
  const url = `${readApiUrl()}${path}`;
  const headers = new Headers({ Accept: "application/json" });

  const token = request.withSession === false ? null : await readSessionToken();
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  const deviceId = await readDeviceId();
  if (deviceId) {
    headers.set("x-device-id", deviceId);
  }
  let body: string | undefined;
  if (request.body !== undefined) {
    headers.set("Content-Type", "application/json");
    body = JSON.stringify(request.body);
  }

  // Sans "omit", un cookie gardé par le téléphone partirait sans en-tête Origin : le serveur
  // refuserait la requête (403 MISSING_OR_NULL_ORIGIN), même avec un jeton valide (ADR 0014).
  const response = await fetch(url, {
    method: request.method ?? "GET",
    headers,
    body,
    credentials: "omit",
  });

  // Session expirée ou révoquée : le jeton ne sert plus à rien, l'appli revient à la connexion.
  if (response.status === 401 && token) {
    try {
      await clearSessionToken();
    } finally {
      notifySessionExpired();
    }
  }
  return response;
}
