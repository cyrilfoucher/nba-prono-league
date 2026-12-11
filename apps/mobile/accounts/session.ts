import { apiFetch, MissingApiUrlError } from "./api-client";
import {
  clearSessionToken,
  readSessionToken,
  saveDeviceId,
  saveSessionToken,
} from "./token-storage";

export type SessionResult =
  | { ok: true }
  // `status` : code HTTP du serveur, null si le serveur n'a pas pu être joint.
  | { ok: false; error: string; status: number | null };

export const NETWORK_ERROR_MESSAGE =
  "Le serveur est injoignable. Vérifier la connexion internet puis réessayer.";
export const UNEXPECTED_ERROR_MESSAGE =
  "Un problème est survenu de notre côté. Nouvel essai possible dans quelques instants.";

export function signIn(identifier: string, password: string): Promise<SessionResult> {
  return requestSession("/api/mobile/sign-in", { identifier, password });
}

export function signInDemo(): Promise<SessionResult> {
  return requestSession("/api/mobile/demo", {});
}

// Le jeton est effacé même si le serveur ne répond pas : la déconnexion ne doit jamais bloquer.
// L'id d'appareil est gardé, pour que le limiteur de tentatives continue de le reconnaître.
export async function signOut(): Promise<void> {
  try {
    if (await readSessionToken()) {
      await apiFetch("/api/auth/sign-out", { method: "POST", body: {} });
    }
  } catch {
    // Réseau coupé : rien à faire de plus, le jeton est effacé juste après.
  } finally {
    await clearSessionToken();
  }
}

export async function hasSessionToken(): Promise<boolean> {
  return (await readSessionToken()) !== null;
}

async function requestSession(path: string, body: object): Promise<SessionResult> {
  let response: Response;
  try {
    response = await apiFetch(path, { method: "POST", body, withSession: false });
  } catch (error) {
    // Une variable absente est une erreur de configuration, pas une coupure réseau.
    if (error instanceof MissingApiUrlError) {
      throw error;
    }
    return { ok: false, error: NETWORK_ERROR_MESSAGE, status: null };
  }

  const json = await readJson(response);
  // Renvoyé même en cas d'erreur : le serveur compte les tentatives de cet appareil avec cet id.
  const deviceId = readStringField(json, "deviceId");
  if (deviceId) {
    await saveDeviceId(deviceId);
  }

  const token = readStringField(json, "token");
  if (response.ok && token) {
    await saveSessionToken(token);
    return { ok: true };
  }
  return {
    ok: false,
    error: readStringField(json, "error") ?? UNEXPECTED_ERROR_MESSAGE,
    status: response.status,
  };
}

async function readJson(response: Response): Promise<unknown> {
  try {
    const json: unknown = await response.json();
    return json;
  } catch {
    return null;
  }
}

function readStringField(json: unknown, key: string): string | null {
  if (typeof json !== "object" || json === null) {
    return null;
  }
  const value: unknown = Reflect.get(json, key);
  return typeof value === "string" && value !== "" ? value : null;
}
