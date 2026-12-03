import {
  DEFAULT_HISTORY_PAGE_SIZE,
  DEFAULT_HISTORY_RESULT_FILTER,
  DEFAULT_HISTORY_SORT,
} from "@repo/core";
import type { PredictionHistoryOptions } from "@repo/db";

export const HISTORY_PATH = "/pronos";

// Id du titre de la section : le navigateur y revient après chaque changement.
export const HISTORY_ANCHOR = "historique";

export const HISTORY_PARAMS = {
  page: "page",
  pageSize: "par-page",
  filter: "resultat",
  sort: "tri",
} as const;

// Les valeurs par défaut sont omises pour garder des adresses courtes.
export function historyHref({ page, pageSize, filter, sort }: PredictionHistoryOptions): string {
  const params = new URLSearchParams();
  if (page !== 1) {
    params.set(HISTORY_PARAMS.page, String(page));
  }
  if (pageSize !== DEFAULT_HISTORY_PAGE_SIZE) {
    params.set(HISTORY_PARAMS.pageSize, String(pageSize));
  }
  if (filter !== DEFAULT_HISTORY_RESULT_FILTER) {
    params.set(HISTORY_PARAMS.filter, filter);
  }
  if (sort !== DEFAULT_HISTORY_SORT) {
    params.set(HISTORY_PARAMS.sort, sort);
  }
  const query = params.toString();
  const path = query === "" ? HISTORY_PATH : `${HISTORY_PATH}?${query}`;
  return `${path}#${HISTORY_ANCHOR}`;
}
