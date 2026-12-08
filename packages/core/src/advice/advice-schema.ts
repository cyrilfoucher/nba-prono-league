import { z } from "zod";

// Réponse attendue de l'IA pour un match : toute réponse qui ne respecte pas ce schéma est rejetée.
export const gameAdviceSchema = z.object({
  winner: z.enum(["home", "visitor"]),
  confidence: z.enum(["low", "medium", "high"]),
  explanation: z.string().trim().min(20).max(280),
});

export type GameAdvice = z.infer<typeof gameAdviceSchema>;
