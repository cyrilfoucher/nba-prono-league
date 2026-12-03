export const HISTORY_PAGE_SIZES = [10, 25, 50] as const;
export const DEFAULT_HISTORY_PAGE_SIZE: HistoryPageSize = 10;
export type HistoryPageSize = (typeof HISTORY_PAGE_SIZES)[number];

export const HISTORY_RESULT_FILTERS = ["tous", "bons", "rates", "en-attente"] as const;
export const DEFAULT_HISTORY_RESULT_FILTER: HistoryResultFilter = "tous";
export type HistoryResultFilter = (typeof HISTORY_RESULT_FILTERS)[number];

export const HISTORY_SORTS = ["recents", "anciens"] as const;
export const DEFAULT_HISTORY_SORT: HistorySort = "recents";
export type HistorySort = (typeof HISTORY_SORTS)[number];

export function parseHistoryPageSize(value: string | undefined): HistoryPageSize {
  const size = Number(value);
  const pageSize = HISTORY_PAGE_SIZES.find((n) => n === size);
  return pageSize ?? DEFAULT_HISTORY_PAGE_SIZE;
}

export function parseHistoryPage(value: string | undefined): number {
  const page = Number(value);
  if (!Number.isInteger(page) || page < 1) {
    return 1;
  }
  return page;
}

export function getHistoryPageCount(total: number, pageSize: HistoryPageSize): number {
  return Math.max(1, Math.ceil(total / pageSize));
}

export function clampHistoryPage(page: number, pageCount: number): number {
  return Math.max(1, Math.min(page, pageCount));
}

export function parseHistoryResultFilter(value: string | undefined): HistoryResultFilter {
  const filter = HISTORY_RESULT_FILTERS.find((v) => v === value);
  return filter ?? DEFAULT_HISTORY_RESULT_FILTER;
}

export function parseHistorySort(value: string | undefined): HistorySort {
  const sort = HISTORY_SORTS.find((v) => v === value);
  return sort ?? DEFAULT_HISTORY_SORT;
}
