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
import {
  DEMO_UNAVAILABLE_MESSAGE,
  readDemoPassword,
  signInDemoAccount,
  signInWithIdentifier,
} from "./sign-in";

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
    await signInWithIdentifier(identifier, password, await headers());
  } catch (error) {
    if (!isAPIError(error)) {
      throw error;
    }
    return { identifier, formError: getSignInErrorMessage(error) };
  }
  redirect(getSafeRedirectPath(readText(formData, NEXT_PATH_PARAM)));
}

export interface DemoSignInState {
  formError?: string;
}

// Connecte le compte de démo. Le mot de passe est lu sur le serveur : il ne passe jamais
// par le navigateur. Signature prévue pour useActionState.
export async function signInDemo(): Promise<DemoSignInState> {
  const password = readDemoPassword();
  if (password === null) {
    return { formError: DEMO_UNAVAILABLE_MESSAGE };
  }
  await ensureDeviceCookie();

  const result = await signInDemoAccount(password, await headers());
  if (!result.ok) {
    return { formError: result.message };
  }
  redirect("/");
}

export async function signOut(): Promise<void> {
  await auth.api.signOut({ headers: await headers() });
  redirect("/");
}
