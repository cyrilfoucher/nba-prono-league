import type { APIError } from "better-auth/api";

export const DEFAULT_ERROR_MESSAGE =
  "Un problème est survenu de notre côté. Nouvel essai possible dans quelques instants.";

// Même message pour un compte inconnu ou un mauvais mot de passe : on ne révèle pas
// si un compte existe.
export const INVALID_CREDENTIALS_MESSAGE = "Identifiant ou mot de passe incorrect.";

// Codes de BASE_ERROR_CODES (better-auth) et USERNAME_ERROR_CODES (plugin username).
const SIGN_UP_MESSAGES: Partial<Record<string, string>> = {
  USER_ALREADY_EXISTS: "Un compte existe déjà avec cet e-mail.",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "Un compte existe déjà avec cet e-mail.",
  USERNAME_IS_ALREADY_TAKEN: "Ce pseudo est déjà pris.",
  INVALID_USERNAME: "Ce pseudo n'est pas valide.",
  USERNAME_TOO_SHORT: "Ce pseudo est trop court.",
  USERNAME_TOO_LONG: "Ce pseudo est trop long.",
  INVALID_EMAIL: "Adresse e-mail invalide.",
  INVALID_PASSWORD: "Ce mot de passe n'est pas valide.",
  PASSWORD_TOO_SHORT: "Ce mot de passe est trop court.",
  PASSWORD_TOO_LONG: "Ce mot de passe est trop long.",
};

const CREDENTIALS_ERROR_CODES = new Set([
  "INVALID_EMAIL_OR_PASSWORD",
  "INVALID_USERNAME_OR_PASSWORD",
  "INVALID_EMAIL",
  "INVALID_PASSWORD",
  "INVALID_USERNAME",
  "USERNAME_TOO_SHORT",
  "USERNAME_TOO_LONG",
  "PASSWORD_TOO_SHORT",
  "PASSWORD_TOO_LONG",
  "USER_NOT_FOUND",
  "CREDENTIAL_ACCOUNT_NOT_FOUND",
  "VALIDATION_ERROR",
]);

// Distingue le refus de enforceRateLimit (rate-limit.ts), dont le message est déjà
// en français, d'un autre 429.
export const TOO_MANY_ATTEMPTS_CODE = "TOO_MANY_ATTEMPTS";

function getTooManyRequestsMessage(error: APIError): string | undefined {
  return error.body?.code === TOO_MANY_ATTEMPTS_CODE ? error.body.message : undefined;
}

export function getSignUpErrorMessage(error: APIError): string {
  const tooManyRequests = getTooManyRequestsMessage(error);
  if (tooManyRequests) {
    return tooManyRequests;
  }
  const code = error.body?.code;
  if (code !== undefined) {
    return SIGN_UP_MESSAGES[code] ?? DEFAULT_ERROR_MESSAGE;
  }
  // Seul notre hook de auth.ts lève une erreur sans code : son message est déjà en français.
  const message = error.body?.message;
  if (error.status === "BAD_REQUEST" && message) {
    return message;
  }
  return DEFAULT_ERROR_MESSAGE;
}

// Compte inconnu, mauvais mot de passe ou identifiant mal formé.
export function isInvalidCredentialsError(error: APIError): boolean {
  const code = error.body?.code;
  return code !== undefined && CREDENTIALS_ERROR_CODES.has(code);
}

export function getSignInErrorMessage(error: APIError): string {
  const tooManyRequests = getTooManyRequestsMessage(error);
  if (tooManyRequests) {
    return tooManyRequests;
  }
  return isInvalidCredentialsError(error) ? INVALID_CREDENTIALS_MESSAGE : DEFAULT_ERROR_MESSAGE;
}

export const PASSWORD_REQUIRED_MESSAGE = "La saisie du mot de passe est requise.";
export const WRONG_CURRENT_PASSWORD_MESSAGE = "Mot de passe actuel incorrect.";
export const WRONG_PASSWORD_MESSAGE = "Mot de passe incorrect.";
export const NEW_PASSWORD_TOO_SHORT_MESSAGE = "Le nouveau mot de passe est trop court.";

// Le hook refuse déjà un nouveau mot de passe trop long : PASSWORD_TOO_LONG ne peut
// venir que du mot de passe actuel, qui est donc forcément faux.
const CHANGE_PASSWORD_MESSAGES: Partial<Record<string, string>> = {
  INVALID_PASSWORD: WRONG_CURRENT_PASSWORD_MESSAGE,
  PASSWORD_TOO_LONG: WRONG_CURRENT_PASSWORD_MESSAGE,
  PASSWORD_TOO_SHORT: NEW_PASSWORD_TOO_SHORT_MESSAGE,
};

const DELETE_ACCOUNT_MESSAGES: Partial<Record<string, string>> = {
  INVALID_PASSWORD: WRONG_PASSWORD_MESSAGE,
  PASSWORD_TOO_LONG: WRONG_PASSWORD_MESSAGE,
};

function getPasswordActionMessage(
  error: APIError,
  messages: Partial<Record<string, string>>,
): string {
  const tooManyRequests = getTooManyRequestsMessage(error);
  if (tooManyRequests) {
    return tooManyRequests;
  }
  const code = error.body?.code;
  if (code !== undefined) {
    return messages[code] ?? DEFAULT_ERROR_MESSAGE;
  }
  // Seul notre hook de auth.ts lève une erreur sans code : son message est déjà en français.
  const message = error.body?.message;
  return error.status === "BAD_REQUEST" && message ? message : DEFAULT_ERROR_MESSAGE;
}

export function getChangePasswordErrorMessage(error: APIError): string {
  return getPasswordActionMessage(error, CHANGE_PASSWORD_MESSAGES);
}

export function getDeleteAccountErrorMessage(error: APIError): string {
  return getPasswordActionMessage(error, DELETE_ACCOUNT_MESSAGES);
}
