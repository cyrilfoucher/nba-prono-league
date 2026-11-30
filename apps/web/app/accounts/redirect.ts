// Nom du paramètre d'URL qui garde la page à rouvrir après la connexion.
export const NEXT_PATH_PARAM = "suivant";

// eslint-disable-next-line no-control-regex -- on cherche justement les caractères de contrôle.
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;

// N'accepte qu'un chemin de ce site. « //exemple.com » ou « /\exemple.com » seraient
// compris par le navigateur comme une autre adresse ; il ignore aussi tabulations et
// retours à la ligne, d'où le refus des caractères de contrôle (« /\t/exemple.com »).
export function getSafeRedirectPath(value: string | string[] | null | undefined): string {
  if (typeof value !== "string") {
    return "/";
  }
  if (
    !value.startsWith("/") ||
    value.startsWith("//") ||
    value.startsWith("/\\") ||
    CONTROL_CHARACTERS.test(value)
  ) {
    return "/";
  }
  return value;
}

// Ajoute « ?suivant=… » à `basePath`, sauf pour l'accueil, où l'on revient déjà par défaut.
export function withNextPath(basePath: string, nextPath: string): string {
  const safePath = getSafeRedirectPath(nextPath);
  if (safePath === "/") {
    return basePath;
  }
  return `${basePath}?${NEXT_PATH_PARAM}=${encodeURIComponent(safePath)}`;
}
