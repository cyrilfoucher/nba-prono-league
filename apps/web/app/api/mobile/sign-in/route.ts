import { isAPIError } from "better-auth/api";
import { z } from "zod";

import {
  DEFAULT_ERROR_MESSAGE,
  getSignInErrorMessage,
  isInvalidCredentialsError,
  TOO_MANY_ATTEMPTS_CODE,
} from "../../../accounts/error-messages";
import { signInWithIdentifier } from "../../../accounts/sign-in";
import { errorResponse, jsonBodyErrorResponse, readJsonBody } from "../../json-body";
import {
  headersWithDeviceId,
  mobileErrorResponse,
  resolveDeviceId,
  tokenResponse,
} from "../mobile-session";

// Bien au-delà d'un e-mail (254 caractères au plus) et d'un mot de passe (128) : seul un corps
// anormal est refusé. Les longueurs elles-mêmes sont vérifiées par Better Auth.
const SIGN_IN_MAX_BODY_BYTES = 2_048;

// Mêmes champs que le formulaire du site : l'identifiant est un e-mail ou un pseudo.
const signInRequestSchema = z.object(
  {
    identifier: z.string("L'identifiant est requis.").trim(),
    password: z.string("Le mot de passe est requis."),
  },
  "Identifiant et mot de passe attendus.",
);

// Connexion de l'appli mobile : renvoie un jeton à envoyer dans « Authorization: Bearer ».
export async function POST(request: Request): Promise<Response> {
  const read = await readJsonBody(request, SIGN_IN_MAX_BODY_BYTES);
  if (!read.ok) {
    return jsonBodyErrorResponse(read.error);
  }
  const parsed = signInRequestSchema.safeParse(read.body);
  if (!parsed.success) {
    return errorResponse(parsed.error.issues[0]?.message ?? "Requête invalide.", 400);
  }

  const { identifier, password } = parsed.data;
  const deviceId = resolveDeviceId(request);
  let responseHeaders: Headers;
  try {
    responseHeaders = await signInWithIdentifier(
      identifier,
      password,
      headersWithDeviceId(request, deviceId),
    );
  } catch (error) {
    if (!isAPIError(error)) {
      throw error;
    }
    if (error.body?.code === TOO_MANY_ATTEMPTS_CODE) {
      return mobileErrorResponse(getSignInErrorMessage(error), 429, deviceId);
    }
    if (isInvalidCredentialsError(error)) {
      return mobileErrorResponse(getSignInErrorMessage(error), 401, deviceId);
    }
    console.error("Échec de la connexion mobile", error.status, error.body?.code);
    return mobileErrorResponse(DEFAULT_ERROR_MESSAGE, 500, deviceId);
  }
  return tokenResponse(responseHeaders, deviceId);
}
