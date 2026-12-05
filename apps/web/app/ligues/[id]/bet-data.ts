import type { BetStatus } from "@repo/core";
import type { BetView } from "@repo/db";

import type { RankingRow } from "./ranking-rows";

// Pari le plus récent, avec son classement s'il est en cours ou terminé.
export interface CurrentBetData {
  bet: BetView;
  status: BetStatus;
  rows: RankingRow[];
  // Perdants définitifs si le pari est terminé, provisoires s'il est en cours.
  loserIds: string[];
}

export interface PastBetData {
  bet: BetView;
  status: BetStatus;
  loserNames: string[];
}
