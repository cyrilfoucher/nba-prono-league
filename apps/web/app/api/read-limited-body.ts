export type ReadBodyResult =
  | { ok: true; text: string }
  // "unreadable" : la lecture a échoué, le plus souvent parce que le navigateur a coupé l'envoi.
  | { ok: false; error: "too-large" | "unreadable" };

// Lit le corps morceau par morceau et s'arrête dès que `maxBytes` est dépassé : un corps géant
// n'est jamais chargé en entier. content-length n'est qu'un raccourci, il peut manquer ou mentir.
export async function readLimitedBody(request: Request, maxBytes: number): Promise<ReadBodyResult> {
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) {
    return { ok: false, error: "too-large" };
  }
  if (request.body === null) {
    return { ok: true, text: "" };
  }

  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        return { ok: false, error: "too-large" };
      }
      text += decoder.decode(value, { stream: true });
    }
  } catch {
    // Pas de journalisation : une déconnexion pendant l'envoi est un cas normal, pas une panne.
    return { ok: false, error: "unreadable" };
  }
  return { ok: true, text: text + decoder.decode() };
}
