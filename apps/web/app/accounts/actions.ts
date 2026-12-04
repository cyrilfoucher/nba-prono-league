"use server";

import { isAPIError } from "better-auth/api";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { readText } from "../components/form-data";
import { DEMO_ACCOUNT } from "../demo/accounts";
import { auth } from "./auth";
import { ensureDeviceCookie } from "./device-cookie";
import {
  getSignInErrorMessage,
  getSignUpErrorMessage,
  TOO_MANY_ATTEMPTS_CODE,
} from "./error-messages";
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

export interface DemoSignInState {
  formError?: string;
}

const DEMO_UNAVAILABLE_MESSAGE = "La démo n'est pas disponible pour le moment.";

// Connecte le compte de démo. Le mot de passe est lu sur le serveur : il ne passe jamais
// par le navigateur. Signature prévue pour useActionState.
export async function signInDemo(): Promise<DemoSignInState> {
  const password = process.env.DEMO_PASSWORD;
  if (!password) {
    console.error("Variable d'environnement manquante : DEMO_PASSWORD");
    return { formError: DEMO_UNAVAILABLE_MESSAGE };
  }
  await ensureDeviceCookie();

  try {
    await auth.api.signInUsername({
      body: { username: DEMO_ACCOUNT.username, password },
      headers: await headers(),
    });
  } catch (error) {
    if (!isAPIError(error)) {
      throw error;
    }
    // Limite atteinte : le message du limiteur donne le délai d'attente.
    if (error.body?.code === TOO_MANY_ATTEMPTS_CODE) {
      return { formError: getSignInErrorMessage(error) };
    }
    // Par exemple : la démo n'a pas encore été créée par /api/demo/reset, ou DEMO_PASSWORD
    // a changé depuis la dernière réinitialisation.
    console.error("Échec de la connexion au compte de démo", error.status, error.body?.code);
    return { formError: DEMO_UNAVAILABLE_MESSAGE };
  }
  redirect("/");
}

export async function signOut(): Promise<void> {
  await auth.api.signOut({ headers: await headers() });
  redirect("/");
}
