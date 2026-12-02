"use server";

import { isAPIError } from "better-auth/api";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { readText } from "../components/form-data";
import { auth } from "./auth";
import { ensureDeviceCookie } from "./device-cookie";
import { getSignInErrorMessage, getSignUpErrorMessage } from "./error-messages";
import {
  getSignUpFieldErrors,
  hasErrors,
  readSignUpValues,
  type SignUpFieldErrors,
} from "./form-data";
import { getSafeRedirectPath, NEXT_PATH_PARAM } from "./redirect";

export interface SignUpState {
  // Valeurs remises dans le formulaire après une erreur (jamais le mot de passe).
  values: { username: string; email: string };
  fieldErrors: SignUpFieldErrors;
  formError?: string;
}

export interface SignInState {
  identifier: string;
  formError?: string;
}

export async function signUp(
  _previousState: SignUpState,
  formData: FormData,
): Promise<SignUpState> {
  const values = readSignUpValues(formData);
  const { username, email, password } = values;
  const keptValues = { username, email };

  const fieldErrors = getSignUpFieldErrors(values);
  if (hasErrors(fieldErrors)) {
    return { values: keptValues, fieldErrors };
  }
  await ensureDeviceCookie();

  try {
    await auth.api.signUpEmail({
      body: { name: username, username, email, password },
      headers: await headers(),
    });
  } catch (error) {
    if (!isAPIError(error)) {
      throw error;
    }
    return { values: keptValues, fieldErrors: {}, formError: getSignUpErrorMessage(error) };
  }
  // redirect() lève une exception : il reste hors du try pour ne pas être attrapé.
  redirect(getSafeRedirectPath(readText(formData, NEXT_PATH_PARAM)));
}

export async function signIn(
  _previousState: SignInState,
  formData: FormData,
): Promise<SignInState> {
  const identifier = readText(formData, "identifier").trim();
  const password = readText(formData, "password");
  await ensureDeviceCookie();

  try {
    const requestHeaders = await headers();
    // Un pseudo ne peut pas contenir « @ » (règle de signUpSchema) : c'est donc un e-mail.
    if (identifier.includes("@")) {
      await auth.api.signInEmail({
        body: { email: identifier, password },
        headers: requestHeaders,
      });
    } else {
      await auth.api.signInUsername({
        body: { username: identifier, password },
        headers: requestHeaders,
      });
    }
  } catch (error) {
    if (!isAPIError(error)) {
      throw error;
    }
    return { identifier, formError: getSignInErrorMessage(error) };
  }
  redirect(getSafeRedirectPath(readText(formData, NEXT_PATH_PARAM)));
}

export async function signOut(): Promise<void> {
  await auth.api.signOut({ headers: await headers() });
  redirect("/");
}
