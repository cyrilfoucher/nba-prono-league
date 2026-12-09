import { afterEach, describe, expect, it, vi } from "vitest";

import { GENERIC_ASSISTANT_ERROR, SESSION_EXPIRED_MESSAGE, sendQuestion } from "./send-question";
import type { AssistantStreamEvent } from "./stream-events";

function mockFetch(response: Response) {
  const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(response);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

const signal = new AbortController().signal;
const history = [
  { role: "user" as const, content: "Q1" },
  { role: "assistant" as const, content: "R1" },
];

describe("sendQuestion", () => {
  it("envoie la question et l'historique en JSON", async () => {
    const fetchMock = mockFetch(new Response('{"type":"done"}\n'));
    await sendQuestion("Q2", history, signal);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe("/api/assistant");
    expect(init?.method).toBe("POST");
    expect(init?.headers).toEqual({ "Content-Type": "application/json" });
    expect(init?.body).toBe(JSON.stringify({ question: "Q2", history }));
  });

  it("lit les événements du flux, et signale une ligne illisible comme une erreur", async () => {
    mockFetch(new Response('{"type":"text","text":"Salut"}\npas du json\n{"type":"done"}\n'));
    const result = await sendQuestion("Q", [], signal);
    if (!result.ok) {
      throw new Error("réponse attendue");
    }
    const events: AssistantStreamEvent[] = [];
    for await (const event of result.events) {
      events.push(event);
    }
    expect(events).toEqual([
      { type: "text", text: "Salut" },
      { type: "error", message: GENERIC_ASSISTANT_ERROR },
      { type: "done" },
    ]);
  });

  it("signale une session expirée sur 401", async () => {
    mockFetch(Response.json({ error: "Connexion requise." }, { status: 401 }));
    expect(await sendQuestion("Q", [], signal)).toEqual({
      ok: false,
      error: { message: SESSION_EXPIRED_MESSAGE, sessionExpired: true },
    });
  });

  it.each([400, 429])("affiche le message du serveur sur %i", async (status) => {
    mockFetch(Response.json({ error: "Message du serveur" }, { status }));
    expect(await sendQuestion("Q", [], signal)).toEqual({
      ok: false,
      error: { message: "Message du serveur", sessionExpired: false },
    });
  });

  it("affiche le message générique si le corps d'une 429 est illisible", async () => {
    mockFetch(new Response("oups", { status: 429 }));
    expect(await sendQuestion("Q", [], signal)).toEqual({
      ok: false,
      error: { message: GENERIC_ASSISTANT_ERROR, sessionExpired: false },
    });
  });

  it.each([413, 415, 500])("affiche le message générique sur %i", async (status) => {
    mockFetch(Response.json({ error: "Détail technique" }, { status }));
    expect(await sendQuestion("Q", [], signal)).toEqual({
      ok: false,
      error: { message: GENERIC_ASSISTANT_ERROR, sessionExpired: false },
    });
  });

  it("laisse remonter un échec réseau", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>().mockRejectedValue(new TypeError("Failed to fetch")),
    );
    await expect(sendQuestion("Q", [], signal)).rejects.toThrow(TypeError);
  });
});
