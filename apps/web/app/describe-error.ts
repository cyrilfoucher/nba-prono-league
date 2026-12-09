// Seuls le nom et le statut HTTP sont journalisés : le message peut reprendre la requête envoyée.
export function describeError(error: unknown): { name: string; status?: number } {
  const name = error instanceof Error ? error.name : "UnknownError";
  if (typeof error === "object" && error !== null && "status" in error) {
    const { status } = error;
    if (typeof status === "number") {
      return { name, status };
    }
  }
  return { name };
}
