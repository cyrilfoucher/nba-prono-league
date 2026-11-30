"use server";

import { isAPIError } from "better-auth/api";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";

import { readText } from "../components/form-data";
import { auth } from "./auth";
import { getSignInErrorMessage, getSignUpErrorMessage } from "./error-messages";
import {
  getSignUpFieldErrors,
  hasErrors,
  readSignUpValues,
  type SignUpFieldErrors,
} from "./form-data";
import { DEVICE_COOKIE } from "./rate-limit";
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

const ONE_YEAR_IN_SECONDS = 365 * 24 * 60 * 60;

// Identifie l'appareil pour la limite des tentatives (voir rate-limit.ts).
async function ensureDeviceCookie(): Promise<void> {
  const cookieStore = await cookies();
  if (cookieStore.has(DEVICE_COOKIE)) {
    return;
  }
  cookieStore.set(DEVICE_COOKIE, crypto.randomUUID(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: ONE_YEAR_IN_SECONDS,
  });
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
