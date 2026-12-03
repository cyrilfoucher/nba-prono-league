import {
  HISTORY_PAGE_SIZES,
  HISTORY_RESULT_FILTERS,
  HISTORY_SORTS,
  type HistoryResultFilter,
  type HistorySort,
} from "@repo/core";
import type { PredictionHistoryOptions } from "@repo/db";

import styles from "./HistoryControls.module.css";
import { historyHref } from "./history-href";
import { OptionLinks } from "./OptionLinks";

const FILTER_LABELS: Record<HistoryResultFilter, string> = {
  tous: "Tous",
  bons: "Bons",
  rates: "Ratés",
  "en-attente": "En attente",
};

const SORT_LABELS: Record<HistorySort, string> = {
  recents: "Plus récents",
  anciens: "Plus anciens",
};

interface HistoryControlsProps {
  query: PredictionHistoryOptions;
}

// Chaque choix ramène à la page 1 : l'ancienne page n'a plus de sens avec une autre liste.
export function HistoryControls({ query }: HistoryControlsProps) {
  return (
    <div className={styles.controls}>
      <OptionLinks
        id="historique-resultat"
        label="Résultat"
        options={HISTORY_RESULT_FILTERS.map((filter) => ({
          key: filter,
          label: FILTER_LABELS[filter],
          href: historyHref({ ...query, filter, page: 1 }),
          isSelected: filter === query.filter,
        }))}
      />
      <OptionLinks
        id="historique-tri"
        label="Tri"
        options={HISTORY_SORTS.map((sort) => ({
          key: sort,
          label: SORT_LABELS[sort],
          href: historyHref({ ...query, sort, page: 1 }),
          isSelected: sort === query.sort,
        }))}
      />
      <OptionLinks
        id="historique-par-page"
        label="Par page"
        options={HISTORY_PAGE_SIZES.map((pageSize) => ({
          key: String(pageSize),
          label: String(pageSize),
          href: historyHref({ ...query, pageSize, page: 1 }),
          isSelected: pageSize === query.pageSize,
        }))}
      />
    </div>
  );
}
