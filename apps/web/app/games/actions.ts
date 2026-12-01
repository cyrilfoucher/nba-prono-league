"use server";

import type { GameSide } from "@repo/core";
import { prisma, savePrediction } from "@repo/db";
import { revalidatePath } from "next/cache";

import { getSafeRedirectPath } from "../accounts/redirect";
import { requireCurrentUser } from "../accounts/session";
import { readText } from "../components/form-data";
import type { PredictionFailure } from "./error-messages";

export interface PredictionState {
  error?: PredictionFailure;
}

// Plus grand entier d'une colonne Int de PostgreSQL : au-delà, Prisma lèverait une erreur.
const MAX_GAME_ID = 2_147_483_647;

function parseGameId(value: string): number | null {
  if (!/^\d+$/.test(value)) {
    return null;
  }
  const gameId = Number(value);
  return gameId > 0 && gameId <= MAX_GAME_ID ? gameId : null;
}

function parsePick(value: string): GameSide | null {
  return value === "home" || value === "visitor" ? value : null;
}

// Une action serveur est appelable sans passer par la page : la session est revérifiée ici.
export async function savePredictionAction(
  _previousState: PredictionState,
  formData: FormData,
): Promise<PredictionState> {
  const path = getSafeRedirectPath(readText(formData, "path"));
  const user = await requireCurrentUser(path);

  const gameId = parseGameId(readText(formData, "gameId"));
  const pick = parsePick(readText(formData, "pick"));
  if (gameId === null || pick === null) {
    return { error: "invalid" };
  }

  const result = await savePrediction(prisma, user.id, gameId, pick);
  // Seule la page des matchs utilise cette action. Un match fermé entre-temps est aussi
  // réaffiché, pour que la carte montre ses boutons inactifs.
  if (result.ok || result.error === "prediction-locked") {
    revalidatePath("/");
  }
  return result.ok ? {} : { error: result.error };
}
