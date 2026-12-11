import { cookies } from "next/headers";

import { auth } from "../../accounts/auth";
import { DEFAULT_ERROR_MESSAGE } from "../../accounts/error-messages";
import { DEVICE_ID_HEADER, isDeviceId } from "../../accounts/rate-limit";

// Outils communs aux routes de connexion de l'appli mobile (/api/mobile/sign-in et /demo).

// L'id envoyé par l'appli, ou un nouveau s'il manque ou n'a pas la bonne forme : utilisé dès
// cette tentative, il est renvoyé à l'appli, qui le garde pour les suivantes.
export function resolveDeviceId(request: Request): string {
  const deviceId = request.headers.get(DEVICE_ID_HEADER);
  return isDeviceId(deviceId) ? deviceId : crypto.randomUUID();
}

// En-têtes transmis à Better Auth : ceux de la requête (IP pour le limiteur), avec l'id retenu.
export function headersWithDeviceId(request: Request, deviceId: string): Headers {
  const headers = new Headers(request.headers);
  headers.set(DEVICE_ID_HEADER, deviceId);
  return headers;
}

export function mobileErrorResponse(message: string, status: number, deviceId: string): Response {
  return Response.json({ error: message, deviceId }, { status });
}

// nextCookies (auth.ts) pose aussi le cookie de session sur cette réponse. L'appli garde le jeton
// dans son stockage sécurisé : le cookie est retiré pour que le jeton n'existe qu'à cet endroit.
async function discardSessionCookie(): Promise<void> {
  const { authCookies } = await auth.$context;
  const { name, attributes } = authCookies.sessionToken;
  (await cookies()).delete({ name, path: attributes.path, secure: attributes.secure });
}

// `responseHeaders` : en-têtes renvoyés par Better Auth après une connexion réussie. Le plugin
// bearer y met le jeton signé (set-auth-token), le seul qu'il accepte ensuite.
export async function tokenResponse(responseHeaders: Headers, deviceId: string): Promise<Response> {
  await discardSessionCookie();
  const token = responseHeaders.get("set-auth-token");
  if (!token) {
    console.error("Jeton de session absent de la réponse de Better Auth");
    return mobileErrorResponse(DEFAULT_ERROR_MESSAGE, 500, deviceId);
  }
  return Response.json({ token, deviceId }, { headers: { "Cache-Control": "no-store" } });
}
