import { z } from "zod";

export const leagueSchema = z.object({
  name: z
    .string()
    .trim()
    .min(3, "Un minimum de 3 caractères est requis")
    .max(35, "Un maximum de 35 caractères est autorisé")
    .refine((name) => !name.includes("🖕"), "Pas d'emoji vulgaire"),
});

export type LeagueInput = z.infer<typeof leagueSchema>;
