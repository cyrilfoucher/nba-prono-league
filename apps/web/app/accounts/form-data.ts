import { signUpSchema, type SignUpInput } from "@repo/core";

export type SignUpField = keyof SignUpInput;
export type SignUpFieldErrors = Partial<Record<SignUpField, string>>;

// Ordre des champs dans le formulaire.
export const SIGN_UP_FIELDS: readonly SignUpField[] = ["username", "email", "password"];

// Un champ absent ou un fichier envoyé à sa place devient une chaîne vide.
export function readText(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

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

export function hasErrors(errors: SignUpFieldErrors): boolean {
  return Object.keys(errors).length > 0;
}
