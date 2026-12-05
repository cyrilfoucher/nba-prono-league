import type { RankingEntry } from "@repo/core";

export interface RankingRow {
  userId: string;
  username: string;
  isCreator: boolean;
  rank: number;
  points: number;
  predictionCount: number;
}

interface RankingRowMember {
  id: string;
  username: string;
  isCreator: boolean;
}

// Ajoute le pseudo à chaque ligne du classement. Un joueur parti entre les deux lectures
// de la base n'a plus de pseudo : sa ligne est ignorée.
export function toRankingRows(entries: RankingEntry[], members: RankingRowMember[]): RankingRow[] {
  const membersById = new Map(members.map((member) => [member.id, member]));
  const rows: RankingRow[] = [];
  for (const entry of entries) {
    const member = membersById.get(entry.userId);
    if (member !== undefined) {
      rows.push({ ...entry, username: member.username, isCreator: member.isCreator });
    }
  }
  return rows;
}

// Ordre d'affichage : par rang, puis par pseudo (alphabétique, sans tenir compte de la casse
// ni des accents) entre ex æquo. Ne modifie pas le tableau reçu.
export function sortRankingRows<Row extends Pick<RankingRow, "rank" | "username">>(
  rows: Row[],
): Row[] {
  return [...rows].sort(
    (a, b) =>
      a.rank - b.rank || a.username.localeCompare(b.username, "fr", { sensitivity: "base" }),
  );
}

// Pseudos des lignes choisies (les perdants d'un pari), dans l'ordre du classement.
export function getRowUsernames(rows: RankingRow[], userIds: readonly string[]): string[] {
  return rows.filter((row) => userIds.includes(row.userId)).map((row) => row.username);
}
