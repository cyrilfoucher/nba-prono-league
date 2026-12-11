import { z } from "zod";

// Prono envoyé au serveur, par le site ou l'appli mobile : on ne fait pas confiance au client, chaque champ est validé avant d'écrire en base.
export const predictionInputSchema = z.object({
  gameId: z
    .int32("L'identifiant d'un match doit être un entier de 32 bits.")
    .positive("L'identifiant d'un match doit être positif."),
  pick: z.enum(
    ["home", "visitor"],
    "Le vainqueur choisi doit être l'équipe à domicile ou à l'extérieur.",
  ),
});

export type PredictionInput = z.infer<typeof predictionInputSchema>;
