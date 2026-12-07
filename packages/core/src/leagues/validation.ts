import { z } from "zod";

import { INVITE_CODE_LENGTH, normalizeInviteCode } from "./invite-code";
import { USERNAME_MAX_LENGTH } from "../accounts/validation";

export const leagueSchema = z.object({
  name: z
    .string()
    .trim()
    .min(3, "Un minimum de 3 caractères est requis")
    .max(35, "Un maximum de 35 caractères est autorisé")
    .refine((name) => !name.includes("🖕"), "Pas d'emoji vulgaire"),
});

export type LeagueInput = z.infer<typeof leagueSchema>;

export const joinLeagueSchema = z.object({
  creatorUsername: z
    .string()
    .trim()
    .toLowerCase()
    .min(1, "Le pseudo du créateur est requis")
    .max(USERNAME_MAX_LENGTH, `Un maximum de ${USERNAME_MAX_LENGTH} caractères est autorisé`),
  code: z
    .string()
    .overwrite(normalizeInviteCode)
    .length(INVITE_CODE_LENGTH, `Le code fait ${INVITE_CODE_LENGTH} caractères`),
});

export type JoinLeagueInput = z.infer<typeof joinLeagueSchema>;
