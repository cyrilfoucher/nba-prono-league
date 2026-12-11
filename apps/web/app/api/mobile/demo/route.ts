import {
  DEMO_UNAVAILABLE_MESSAGE,
  readDemoPassword,
  signInDemoAccount,
} from "../../../accounts/sign-in";
import { jsonBodyErrorResponse, isJsonRequest } from "../../json-body";
import {
  headersWithDeviceId,
  mobileErrorResponse,
  resolveDeviceId,
  tokenResponse,
} from "../mobile-session";

// Connexion de l'appli mobile au compte de démo. Le mot de passe est lu sur le serveur : il ne
// passe jamais par le téléphone. Aucun corps n'est lu ; le type JSON est exigé contre le CSRF,
// comme pour les autres routes.
export async function POST(request: Request): Promise<Response> {
  if (!isJsonRequest(request)) {
    return jsonBodyErrorResponse("not-json");
  }
  const deviceId = resolveDeviceId(request);
  const password = readDemoPassword();
  if (password === null) {
    return mobileErrorResponse(DEMO_UNAVAILABLE_MESSAGE, 503, deviceId);
  }

  const result = await signInDemoAccount(password, headersWithDeviceId(request, deviceId));
  if (!result.ok) {
    const status = result.error === "too-many-attempts" ? 429 : 503;
    return mobileErrorResponse(result.message, status, deviceId);
  }
  return tokenResponse(result.responseHeaders, deviceId);
}
