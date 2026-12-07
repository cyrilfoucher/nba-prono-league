// Next fournit le segment d'URL encore encodé (« 3n9%2067p ») : on le décode une fois.
// Un encodage invalide (« %E0 ») donne null, traité comme une invitation introuvable.
export function decodeUrlParam(param: string): string | null {
  try {
    return decodeURIComponent(param);
  } catch (error) {
    if (error instanceof URIError) {
      return null;
    }
    throw error;
  }
}
