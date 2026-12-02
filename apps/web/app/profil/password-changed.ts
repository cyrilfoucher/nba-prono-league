export const PASSWORD_CHANGED_PARAM = "mot-de-passe";
export const PASSWORD_CHANGED_VALUE = "modifie";

export const PASSWORD_CHANGED_MESSAGE =
  "Mot de passe modifié. Les autres appareils ont été déconnectés.";

export function isPasswordChanged(value: string | string[] | undefined): boolean {
  return value === PASSWORD_CHANGED_VALUE;
}
