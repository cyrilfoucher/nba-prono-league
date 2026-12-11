"use server";

import { predictionInputSchema } from "@repo/core";
import { prisma, savePrediction } from "@repo/db";
import { revalidatePath } from "next/cache";

import { getSafeRedirectPath } from "../accounts/redirect";
import { requireCurrentUser } from "../accounts/session";
import { readText } from "../components/form-data";
import type { PredictionFailure } from "./error-messages";

export interface PredictionState {
  error?: PredictionFailure;
}

// Le formulaire envoie du texte. Seule une suite de chiffres devient un nombre : « 1e3 »,
// « 0x10 » ou « 12.0 » seraient acceptés par Number() mais ne viennent pas de la page.
function readFormInteger(formData: FormData, name: string): number | null {
  const value = readText(formData, name);
  return /^\d+$/.test(value) ? Number(value) : null;
}

// Une action serveur est appelable sans passer par la page : la session est revérifiée ici.
export async function savePredictionAction(
  _previousState: PredictionState,
  formData: FormData,
): Promise<PredictionState> {
  const path = getSafeRedirectPath(readText(formData, "path"));
  const user = await requireCurrentUser(path);

  const parsed = predictionInputSchema.safeParse({
    gameId: readFormInteger(formData, "gameId"),
    pick: readText(formData, "pick"),
  });
  if (!parsed.success) {
    return { error: "invalid" };
  }

  const { gameId, pick } = parsed.data;
  const result = await savePrediction(prisma, user.id, gameId, pick);
  // Seule la page des matchs utilise cette action. Un match fermé entre-temps est aussi
  // réaffiché, pour que la carte montre ses boutons inactifs.
  if (result.ok || result.error === "prediction-locked") {
    revalidatePath("/");
  }
  return result.ok ? {} : { error: result.error };
}
