import { DEFAULT_HISTORY_PAGE_SIZE } from "@repo/core";

import { HISTORY_PARAMS } from "../pronos/history-href";

// Identifiant du pari dont on regarde la période.
export const BET_PARAM = "pari";

interface MemberPredictionsHrefOptions {
  leagueId: string;
  memberId: string;
  betId?: string | undefined;
  page?: number;
  pageSize?: number;
}

// Adresse de la page des pronos d'un membre. Les valeurs par défaut sont omises.
export function memberPredictionsHref({
  leagueId,
  memberId,
  betId,
  page = 1,
  pageSize = DEFAULT_HISTORY_PAGE_SIZE,
}: MemberPredictionsHrefOptions): string {
  const path = `/ligues/${encodeURIComponent(leagueId)}/membres/${encodeURIComponent(memberId)}`;
  const params = new URLSearchParams();
  if (betId !== undefined) {
    params.set(BET_PARAM, betId);
  }
  if (page !== 1) {
    params.set(HISTORY_PARAMS.page, String(page));
  }
  if (pageSize !== DEFAULT_HISTORY_PAGE_SIZE) {
    params.set(HISTORY_PARAMS.pageSize, String(pageSize));
  }
  const query = params.toString();
  return query === "" ? path : `${path}?${query}`;
}

// Lien d'une ligne du classement d'un pari. Un participant parti de la ligue y reste,
// mais sa page serait introuvable : sa ligne n'a pas de lien.
export function betRankingRowHref(
  leagueId: string,
  betId: string,
  memberIds: readonly string[],
): (row: { userId: string }) => string | undefined {
  return ({ userId }) =>
    memberIds.includes(userId)
      ? memberPredictionsHref({ leagueId, memberId: userId, betId })
      : undefined;
}
