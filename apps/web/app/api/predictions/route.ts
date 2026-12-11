import { predictionInputSchema } from "@repo/core";
import { prisma, savePrediction, type SavePredictionResult } from "@repo/db";

import { getCurrentUser } from "../../accounts/session";
import { describeError } from "../../describe-error";
import { getPredictionErrorMessage } from "../../games/error-messages";
import { errorResponse, jsonBodyErrorResponse, readJsonBody } from "../json-body";

// {"gameId":2147483647,"pick":"visitor"} fait 39 octets : la marge couvre les espaces.
const PREDICTION_MAX_BODY_BYTES = 1_024;

const ERROR_STATUS: Record<Extract<SavePredictionResult, { ok: false }>["error"], number> = {
  "game-not-found": 404,
  "prediction-locked": 409,
};

// Enregistre le prono du joueur connecté, par cookie (site) ou par jeton (appli mobile).
// Le compte de démo peut pronostiquer (docs/decisions/0009).
export async function POST(request: Request): Promise<Response> {
  const user = await getCurrentUser();
  if (user === null) {
    return errorResponse("Connexion requise.", 401);
  }
  const read = await readJsonBody(request, PREDICTION_MAX_BODY_BYTES);
  if (!read.ok) {
    return jsonBodyErrorResponse(read.error);
  }
  const parsed = predictionInputSchema.safeParse(read.body);
  if (!parsed.success) {
    return errorResponse(
      parsed.error.issues[0]?.message ?? getPredictionErrorMessage("invalid"),
      400,
    );
  }

  const { gameId, pick } = parsed.data;
  let result: SavePredictionResult;
  try {
    result = await savePrediction(prisma, user.id, gameId, pick);
  } catch (error) {
    console.error("Échec de l'enregistrement d'un prono", describeError(error));
    return errorResponse(
      "Le prono n'a pas pu être enregistré. Nouvel essai possible dans un instant.",
      500,
    );
  }
  if (!result.ok) {
    return errorResponse(getPredictionErrorMessage(result.error), ERROR_STATUS[result.error]);
  }
  return Response.json({ gameId, pick });
}
