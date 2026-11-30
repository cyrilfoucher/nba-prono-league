export function formatMemberCount(count: number): string {
  return count <= 1 ? `${String(count)} membre` : `${String(count)} membres`;
}
