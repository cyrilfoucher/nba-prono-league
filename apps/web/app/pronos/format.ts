// « 1er », « 2e », « 3e ex æquo »…
export function formatRank(rank: number, isTied: boolean): string {
  const ordinal = rank === 1 ? "1er" : `${String(rank)}e`;
  return isTied ? `${ordinal} ex æquo` : ordinal;
}

export function formatPoints(points: number): string {
  return points <= 1 ? `${String(points)} point` : `${String(points)} points`;
}

const percentFormat = new Intl.NumberFormat("fr-FR", {
  style: "percent",
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

// 0,995 → « 99,5 % » (avec l'espace insécable produite par Intl).
export function formatSuccessRate(rate: number): string {
  return percentFormat.format(rate);
}
