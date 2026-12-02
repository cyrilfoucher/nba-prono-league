"use server";

import { isAPIError } from "better-auth/api";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { auth } from "../accounts/auth";
import { withNextPath } from "../accounts/redirect";
import { ensureDeviceCookie } from "../accounts/device-cookie";
import {
  getChangePasswordErrorMessage,
  getDeleteAccountErrorMessage,
} from "../accounts/error-messages";
import {
  getChangePasswordFieldErrors,
  hasErrors,
  readChangePasswordValues,
  type ChangePasswordFieldErrors,
} from "../accounts/form-data";
import { readText } from "../components/form-data";
import { PASSWORD_CHANGED_PARAM, PASSWORD_CHANGED_VALUE } from "./password-changed";

// Aucun mot de passe dans ces états : ils repartent vers le navigateur.
export interface ChangePasswordState {
  fieldErrors: ChangePasswordFieldErrors;
  formError?: string;
}

export interface DeleteAccountState {
  formError?: string;
}

const SIGN_IN_AGAIN_PATH = withNextPath("/connexion", "/profil");

// Le message passe par l'adresse : le changement de session recrée le formulaire et
// efface son état.
const PASSWORD_CHANGED_PATH = `/profil?${PASSWORD_CHANGED_PARAM}=${PASSWORD_CHANGED_VALUE}`;

export async function changePassword(
  _previousState: ChangePasswordState,
  formData: FormData,
): Promise<ChangePasswordState> {
  const values = readChangePasswordValues(formData);
  const fieldErrors = getChangePasswordFieldErrors(values);
  if (hasErrors(fieldErrors)) {
    return { fieldErrors };
  }
  await ensureDeviceCookie();

  let sessionExpired = false;
  try {
    await auth.api.changePassword({
      body: {
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
        revokeOtherSessions: true,
      },
      headers: await headers(),
    });
  } catch (error) {
    if (!isAPIError(error)) {
      throw error;
    }
    if (error.status !== "UNAUTHORIZED") {
      return { fieldErrors: {}, formError: getChangePasswordErrorMessage(error) };
    }
    sessionExpired = true;
  }
  // redirect() lève une exception : il reste hors du try pour ne pas être attrapé.
  redirect(sessionExpired ? SIGN_IN_AGAIN_PATH : PASSWORD_CHANGED_PATH);
}

export async function deleteAccount(
  _previousState: DeleteAccountState,
  formData: FormData,
): Promise<DeleteAccountState> {
  const password = readText(formData, "password");
  await ensureDeviceCookie();

  let sessionExpired = false;
  try {
    await auth.api.deleteUser({ body: { password }, headers: await headers() });
  } catch (error) {
    if (!isAPIError(error)) {
      throw error;
    }
    if (error.status !== "UNAUTHORIZED") {
      return { formError: getDeleteAccountErrorMessage(error) };
    }
    sessionExpired = true;
  }
  redirect(sessionExpired ? SIGN_IN_AGAIN_PATH : "/");
}
