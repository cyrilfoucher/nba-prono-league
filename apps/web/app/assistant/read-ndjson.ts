// Découpe un flux NDJSON en lignes. Un morceau reçu peut s'arrêter au milieu d'une ligne,
// voire au milieu d'une lettre accentuée : le reste est gardé pour la lecture suivante.
export async function* readNdjsonLines(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finished = false;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        if (line.trim() !== "") {
          yield line;
        }
      }
    }
    finished = true;
    buffer += decoder.decode();
    if (buffer.trim() !== "") {
      yield buffer;
    }
  } finally {
    // Lecture arrêtée avant la fin (erreur, ligne illisible) : annuler le flux ferme la
    // connexion, et le serveur cesse d'appeler l'IA.
    if (!finished) {
      await reader.cancel().catch(() => undefined);
    }
    reader.releaseLock();
  }
}
