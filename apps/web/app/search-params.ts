export type SearchParams = Record<string, string | string[] | undefined>;

// Un paramètre répété (?tri=a&tri=b) est ambigu : on le traite comme absent.
export function readParam(searchParams: SearchParams, name: string): string | undefined {
  const value = searchParams[name];
  return typeof value === "string" ? value : undefined;
}
