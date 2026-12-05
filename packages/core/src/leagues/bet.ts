import { z } from "zod";
import { isValidDate, shiftDay } from "../games/day";
import type { RankingEntry } from "../predictions/ranking";

export const BET_MAX_DAYS = 31;

export const betSchema = z
  .object({
    stake: z
      .string()
      .trim()
      .min(3, "Un minimum de 3 caractères est requis")
      .max(80, "Un maximum de 80 caractères est autorisé")
      .refine((stake) => !stake.includes("🖕"), "Pas d'emoji vulgaire"),
    startDay: z.string().refine(isValidDate, "Date invalide"),
    endDay: z.string().refine(isValidDate, "Date invalide"),
  })
  .refine(
    (data) => {
      // Une date invalide porte déjà son erreur : on ne compare pas (shiftDay planterait).
      if (!isValidDate(data.startDay) || !isValidDate(data.endDay)) {
        return true;
      }
      return data.startDay <= data.endDay;
    },
    {
      message: "La date de fin doit être le jour du début ou plus tard",
      path: ["endDay"],
    },
  )
  .refine(
    (data) => {
      if (!isValidDate(data.startDay) || !isValidDate(data.endDay)) {
        return true;
      }
      return data.endDay <= shiftDay(data.startDay, BET_MAX_DAYS - 1);
    },
    {
      message: `Un pari dure ${BET_MAX_DAYS} jours au plus`,
      path: ["endDay"],
    },
  );

export type BetInput = z.infer<typeof betSchema>;

export function isBetStartAllowed(startDay: string, today: string): boolean {
  return startDay > today;
}

export type BetStatus = "a-venir" | "en-cours" | "termine" | "annule";

export const BET_MIN_PARTICIPANTS = 2;

// Les dates sont des jours de Paris au format AAAA-MM-JJ.
export function getBetStatus(
  startDay: string,
  endDay: string,
  participantCount: number,
  today: string,
): BetStatus {
  if (today < startDay) {
    return "a-venir";
  }
  if (participantCount < BET_MIN_PARTICIPANTS) {
    return "annule";
  }
  if (today <= endDay) {
    return "en-cours";
  }
  return "termine";
}

// `ranking` vient de getLeagueRanking : trié du premier au dernier, ex aequo au même rang.

export function getBetLosers(ranking: RankingEntry[]): string[] {
  const last = ranking.at(-1);
  if (last === undefined) {
    return [];
  }
  return ranking.filter((entry) => last.rank === entry.rank).map((loser) => loser.userId);
}

// Tous ex aequo : personne n'est encore distancé, désigner tout le monde comme perdant n'aurait pas de sens.
export function getProvisionalBetLosers(ranking: RankingEntry[]): string[] {
  const losers = getBetLosers(ranking);
  if (losers.length === ranking.length) {
    return [];
  }
  return losers;
}
