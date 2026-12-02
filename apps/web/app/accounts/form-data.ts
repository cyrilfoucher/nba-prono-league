import {
  changePasswordSchema,
  signUpSchema,
  type ChangePasswordInput,
  type SignUpInput,
} from "@repo/core";

import { readText } from "../components/form-data";

export type SignUpField = keyof SignUpInput;
export type SignUpFieldErrors = Partial<Record<SignUpField, string>>;

// Ordre des champs dans le formulaire.
export const SIGN_UP_FIELDS: readonly SignUpField[] = ["username", "email", "password"];

// Le mot de passe n'est pas trimé : il est gardé tel quel, comme dans signUpSchema.
export function readSignUpValues(formData: FormData): SignUpInput {
  return {
    username: readText(formData, "username").trim(),
    email: readText(formData, "email").trim(),
    password: readText(formData, "password"),
  };
}

function isSignUpField(value: PropertyKey | undefined): value is SignUpField {
  return SIGN_UP_FIELDS.some((field) => field === value);
}

// Premier message de signUpSchema pour chaque champ, vide si tout est valide.
export function getSignUpFieldErrors(values: SignUpInput): SignUpFieldErrors {
  const result = signUpSchema.safeParse(values);
  const errors: SignUpFieldErrors = {};
  if (result.success) {
    return errors;
  }
  for (const issue of result.error.issues) {
    const field = issue.path[0];
    if (isSignUpField(field) && errors[field] === undefined) {
      errors[field] = issue.message;
    }
  }
  return errors;
}

export type ChangePasswordField = keyof ChangePasswordInput;
export type ChangePasswordFieldErrors = Partial<Record<ChangePasswordField, string>>;

export const CHANGE_PASSWORD_FIELDS: readonly ChangePasswordField[] = [
  "currentPassword",
  "newPassword",
  "confirmation",
];

// Aucun mot de passe n'est trimé, comme dans changePasswordSchema.
export function readChangePasswordValues(formData: FormData): ChangePasswordInput {
  return {
    currentPassword: readText(formData, "currentPassword"),
    newPassword: readText(formData, "newPassword"),
    confirmation: readText(formData, "confirmation"),
  };
}

function isChangePasswordField(value: PropertyKey | undefined): value is ChangePasswordField {
  return CHANGE_PASSWORD_FIELDS.some((field) => field === value);
}

// Premier message de changePasswordSchema pour chaque champ, vide si tout est valide.
export function getChangePasswordFieldErrors(
  values: ChangePasswordInput,
): ChangePasswordFieldErrors {
  const result = changePasswordSchema.safeParse(values);
  const errors: ChangePasswordFieldErrors = {};
  if (result.success) {
    return errors;
  }
  for (const issue of result.error.issues) {
    const field = issue.path[0];
    if (isChangePasswordField(field) && errors[field] === undefined) {
      errors[field] = issue.message;
    }
  }
  return errors;
}

export function hasErrors(errors: Partial<Record<string, string>>): boolean {
  return Object.keys(errors).length > 0;
}
