import { getCurrentParisDay, isAvailableDay, isPredictionOpen } from "@repo/core";
import { getCurrentUser } from "../../accounts/session";
import { errorResponse } from "../json-body";
import { getGamesOfDay, getPredictionsOfUser, prisma } from "@repo/db";
import { describeError } from "../../describe-error";
// Matchs d'un jour pour l'appli mobile, avec le prono du joueur connecté et l'avis de l'IA.
// Réservée aux joueurs connectés, par jeton (mobile) ou par cookie (site).

export async function GET(request: Request): Promise<Response> {
  const user = await getCurrentUser();
  if (!user) {
    return errorResponse("Connexion requise.", 401);
  }
  // Sans jour demandé, le téléphone reçoit les matchs d'aujourd'hui, comme la page d'accueil du site.
  const requestedDay = new URL(request.url).searchParams.get("jour");
  const today = getCurrentParisDay();
  if (requestedDay !== null && !isAvailableDay(requestedDay, today)) {
    return errorResponse("Jour invalide.", 400);
  }
  const day = requestedDay ?? today;
  try {
    const games = await getGamesOfDay(prisma, day);
    const predictions = await getPredictionsOfUser(
      prisma,
      user.id,
      games.map((game) => game.id),
    );
    return Response.json(
      {
        day,
        games: games.map((game) => ({
          ...game,
          pick: predictions.find((prediction) => prediction.gameId === game.id)?.pick ?? null,
          isOpen: isPredictionOpen(game),
        })),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("Échec de la lecture des matchs du jour", describeError(error));
    return errorResponse(
      "Les matchs n'ont pas pu être chargés. Nouvel essai possible dans un instant.",
      500,
    );
  }
}
