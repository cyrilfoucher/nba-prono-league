import { MissingApiUrlError } from "./api-client";
import { UNEXPECTED_ERROR_MESSAGE } from "./session";

export const MISSING_API_URL_MESSAGE = "La connexion n'est pas disponible pour le moment.";

// Message à afficher quand la connexion échoue par une exception plutôt que par une réponse.
export function getSignInErrorMessage(error: unknown): string {
  if (error instanceof MissingApiUrlError) {
    // Le détail de configuration est pour le développeur, pas pour le joueur.
    console.error(error.message);
    return MISSING_API_URL_MESSAGE;
  }
  return UNEXPECTED_ERROR_MESSAGE;
}
