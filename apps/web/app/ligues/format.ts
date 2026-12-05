import type { BetStatus } from "@repo/core";

export function formatMemberCount(count: number): string {
  return count <= 1 ? `${String(count)} membre` : `${String(count)} membres`;
}

const betDayOptions: Intl.DateTimeFormatOptions = {
  timeZone: "Europe/Paris",
  weekday: "short",
  day: "numeric",
  month: "long",
};
const betDayFormat = new Intl.DateTimeFormat("fr-FR", betDayOptions);
const betDayWithYearFormat = new Intl.DateTimeFormat("fr-FR", {
  ...betDayOptions,
  year: "numeric",
});

// Midi UTC tombe toujours le même jour à Paris (UTC+1 ou UTC+2).
function formatBetDay(day: string, withYear: boolean): string {
  const format = withYear ? betDayWithYearFormat : betDayFormat;
  return format.format(new Date(`${day}T12:00:00Z`));
}

interface BetPeriodOptions {
  withYear?: boolean;
}

// « Du sam. 5 décembre au dim. 13 décembre », ou « Le sam. 5 décembre » sur un seul jour.
// Avec `withYear` : « Du lun. 28 décembre 2026 au dim. 3 janvier 2027 ».
export function formatBetPeriod(
  startDay: string,
  endDay: string,
  { withYear = false }: BetPeriodOptions = {},
): string {
  if (startDay === endDay) {
    return `Le ${formatBetDay(startDay, withYear)}`;
  }
  return `Du ${formatBetDay(startDay, withYear)} au ${formatBetDay(endDay, withYear)}`;
}

export function formatParticipantCount(count: number): string {
  if (count === 0) {
    return "Aucun inscrit";
  }
  return count === 1 ? "1 inscrit" : `${String(count)} inscrits`;
}

interface LosersOptions {
  provisional?: boolean;
}

// « Perdant : Tom » ou « Perdants : Tom, Sarah » en cas d'égalité à la dernière place.
// Avec `provisional` : « Perdant provisoire : Tom » ou « Perdants provisoires : Tom, Sarah ».
export function formatLosers(
  usernames: readonly string[],
  { provisional = false }: LosersOptions = {},
): string {
  const plural = usernames.length > 1;
  const label = plural ? "Perdants" : "Perdant";
  const suffix = provisional ? (plural ? " provisoires" : " provisoire") : "";
  return `${label}${suffix} : ${usernames.join(", ")}`;
}

export const BET_STATUS_LABELS: Record<BetStatus, string> = {
  "a-venir": "À venir",
  "en-cours": "En cours",
  termine: "Terminé",
  annule: "Annulé",
};
