import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { username } from "better-auth/plugins";
import { describe, expect, it } from "vitest";

import {
  DEFAULT_ERROR_MESSAGE,
  getChangePasswordErrorMessage,
  getDeleteAccountErrorMessage,
  getSignInErrorMessage,
  getSignUpErrorMessage,
  INVALID_CREDENTIALS_MESSAGE,
  NEW_PASSWORD_TOO_SHORT_MESSAGE,
  TOO_MANY_ATTEMPTS_CODE,
  WRONG_CURRENT_PASSWORD_MESSAGE,
  WRONG_PASSWORD_MESSAGE,
} from "./error-messages";

const TOO_MANY_ATTEMPTS_MESSAGE = "Trop de tentatives. Nouvel essai possible dans 4 minutes.";

function tooManyAttemptsError(): APIError {
  return new APIError("TOO_MANY_REQUESTS", {
    code: TOO_MANY_ATTEMPTS_CODE,
    message: TOO_MANY_ATTEMPTS_MESSAGE,
  });
}

const SIGN_UP_MESSAGES: [string, string][] = [
  ["USER_ALREADY_EXISTS", "Un compte existe déjà avec cet e-mail."],
  ["USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL", "Un compte existe déjà avec cet e-mail."],
  ["USERNAME_IS_ALREADY_TAKEN", "Ce pseudo est déjà pris."],
  ["INVALID_USERNAME", "Ce pseudo n'est pas valide."],
  ["USERNAME_TOO_SHORT", "Ce pseudo est trop court."],
  ["USERNAME_TOO_LONG", "Ce pseudo est trop long."],
  ["INVALID_EMAIL", "Adresse e-mail invalide."],
  ["INVALID_PASSWORD", "Ce mot de passe n'est pas valide."],
  ["PASSWORD_TOO_SHORT", "Ce mot de passe est trop court."],
  ["PASSWORD_TOO_LONG", "Ce mot de passe est trop long."],
];

const CREDENTIALS_CODES = [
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
];

describe("getSignUpErrorMessage", () => {
  it.each(SIGN_UP_MESSAGES)("traduit %s", (code, message) => {
    expect(getSignUpErrorMessage(new APIError("BAD_REQUEST", { code, message: "anglais" }))).toBe(
      message,
    );
  });

  it("renvoie le message par défaut pour un code inconnu", () => {
    const error = new APIError("BAD_REQUEST", { code: "CODE_INCONNU", message: "Unknown" });
    expect(getSignUpErrorMessage(error)).toBe(DEFAULT_ERROR_MESSAGE);
  });

  it("renvoie tel quel le message français du hook (BAD_REQUEST sans code)", () => {
    const error = new APIError("BAD_REQUEST", { message: "Inscription invalide" });
    expect(getSignUpErrorMessage(error)).toBe("Inscription invalide");
  });

  it("renvoie le message par défaut sans code ni message", () => {
    expect(getSignUpErrorMessage(new APIError("BAD_REQUEST"))).toBe(DEFAULT_ERROR_MESSAGE);
  });

  it("renvoie le message par défaut pour un autre statut sans code", () => {
    const error = new APIError("INTERNAL_SERVER_ERROR", { message: "Database down" });
    expect(getSignUpErrorMessage(error)).toBe(DEFAULT_ERROR_MESSAGE);
  });

  it("renvoie le message par défaut quand le quota de requêtes est dépassé (429)", () => {
    const error = new APIError("TOO_MANY_REQUESTS", { message: "Too many requests" });
    expect(getSignUpErrorMessage(error)).toBe(DEFAULT_ERROR_MESSAGE);
  });

  it("renvoie tel quel le message français de la limite des tentatives", () => {
    expect(getSignUpErrorMessage(tooManyAttemptsError())).toBe(TOO_MANY_ATTEMPTS_MESSAGE);
  });
});

describe("getSignInErrorMessage", () => {
  it.each(CREDENTIALS_CODES)("donne le même message d'identifiants pour %s", (code) => {
    expect(getSignInErrorMessage(new APIError("UNAUTHORIZED", { code }))).toBe(
      INVALID_CREDENTIALS_MESSAGE,
    );
  });

  it("renvoie le message par défaut pour un code inconnu", () => {
    expect(getSignInErrorMessage(new APIError("BAD_REQUEST", { code: "CODE_INCONNU" }))).toBe(
      DEFAULT_ERROR_MESSAGE,
    );
  });

  it("renvoie le message par défaut sans code", () => {
    const error = new APIError("TOO_MANY_REQUESTS", { message: "Too many requests" });
    expect(getSignInErrorMessage(error)).toBe(DEFAULT_ERROR_MESSAGE);
  });

  it("renvoie tel quel le message français de la limite des tentatives", () => {
    expect(getSignInErrorMessage(tooManyAttemptsError())).toBe(TOO_MANY_ATTEMPTS_MESSAGE);
  });
});

const CHANGE_PASSWORD_MESSAGES: [string, string][] = [
  ["INVALID_PASSWORD", WRONG_CURRENT_PASSWORD_MESSAGE],
  ["PASSWORD_TOO_LONG", WRONG_CURRENT_PASSWORD_MESSAGE],
  ["PASSWORD_TOO_SHORT", NEW_PASSWORD_TOO_SHORT_MESSAGE],
];

const DELETE_ACCOUNT_MESSAGES: [string, string][] = [
  ["INVALID_PASSWORD", WRONG_PASSWORD_MESSAGE],
  ["PASSWORD_TOO_LONG", WRONG_PASSWORD_MESSAGE],
];

describe.each([
  ["getChangePasswordErrorMessage", getChangePasswordErrorMessage, CHANGE_PASSWORD_MESSAGES],
  ["getDeleteAccountErrorMessage", getDeleteAccountErrorMessage, DELETE_ACCOUNT_MESSAGES],
])("%s", (_name, getMessage, messages) => {
  it.each(messages)("traduit %s", (code, message) => {
    expect(getMessage(new APIError("BAD_REQUEST", { code, message: "Invalid password" }))).toBe(
      message,
    );
  });

  it("renvoie tel quel le message français de la limite des tentatives (429)", () => {
    expect(getMessage(tooManyAttemptsError())).toBe(TOO_MANY_ATTEMPTS_MESSAGE);
  });

  it("renvoie le message par défaut pour un autre 429", () => {
    const error = new APIError("TOO_MANY_REQUESTS", { message: "Too many requests" });
    expect(getMessage(error)).toBe(DEFAULT_ERROR_MESSAGE);
  });

  it("renvoie tel quel le message français du hook (BAD_REQUEST sans code)", () => {
    const error = new APIError("BAD_REQUEST", { message: "Mot de passe invalide" });
    expect(getMessage(error)).toBe("Mot de passe invalide");
  });

  it("renvoie le message par défaut pour un code inconnu", () => {
    const error = new APIError("BAD_REQUEST", { code: "CODE_INCONNU", message: "Unknown" });
    expect(getMessage(error)).toBe(DEFAULT_ERROR_MESSAGE);
  });

  it("renvoie le message par défaut sans code ni message", () => {
    expect(getMessage(new APIError("BAD_REQUEST"))).toBe(DEFAULT_ERROR_MESSAGE);
  });

  it("renvoie le message par défaut pour un autre statut sans code", () => {
    const error = new APIError("INTERNAL_SERVER_ERROR", { message: "Database down" });
    expect(getMessage(error)).toBe(DEFAULT_ERROR_MESSAGE);
  });
});

describe("codes d'erreur de better-auth", () => {
  // Instance sans base configurée (adaptateur mémoire par défaut) : elle ne sert qu'à lire la liste des codes (base + plugin username).
  const { $ERROR_CODES } = betterAuth({
    baseURL: "http://localhost:3000",
    plugins: [username()],
  });
  const knownCodes = new Set(Object.keys($ERROR_CODES));

  it.each([
    ...SIGN_UP_MESSAGES.map(([code]) => code),
    ...CREDENTIALS_CODES,
    ...CHANGE_PASSWORD_MESSAGES.map(([code]) => code),
    ...DELETE_ACCOUNT_MESSAGES.map(([code]) => code),
  ])("%s existe toujours dans better-auth", (code) => {
    expect(knownCodes.has(code)).toBe(true);
  });
});
