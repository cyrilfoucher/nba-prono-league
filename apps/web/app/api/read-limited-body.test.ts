import { describe, expect, it } from "vitest";

import { readLimitedBody } from "./read-limited-body";

function streamOf(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });
}

function requestWith(body: BodyInit | null, headers: Record<string, string> = {}): Request {
  // Node exige duplex pour un corps en flux ; le type RequestInit du DOM ne le connaît pas.
  const init: RequestInit & { duplex: "half" } = { method: "POST", body, headers, duplex: "half" };
  return new Request("http://localhost/api", init);
}

describe("readLimitedBody", () => {
  it("renvoie le texte d'un corps sous la limite", async () => {
    await expect(readLimitedBody(requestWith('{"a":"é"}'), 100)).resolves.toEqual({
      ok: true,
      text: '{"a":"é"}',
    });
  });

  it("accepte un corps d'exactement la taille limite, en octets", async () => {
    // « é » occupe 2 octets en UTF-8 : 4 octets au total.
    await expect(readLimitedBody(requestWith("éé"), 4)).resolves.toEqual({ ok: true, text: "éé" });
    await expect(readLimitedBody(requestWith("éé"), 3)).resolves.toEqual({
      ok: false,
      error: "too-large",
    });
  });

  it("refuse sans lire le corps quand content-length annonce plus que la limite", async () => {
    const request = requestWith("court", { "content-length": "1000000" });

    await expect(readLimitedBody(request, 100)).resolves.toEqual({ ok: false, error: "too-large" });
    expect(request.bodyUsed).toBe(false);
  });

  it("refuse un corps trop gros même sans content-length, en lisant par morceaux", async () => {
    const request = requestWith(streamOf(["a".repeat(60), "a".repeat(60)]));

    expect(request.headers.get("content-length")).toBeNull();
    await expect(readLimitedBody(request, 100)).resolves.toEqual({ ok: false, error: "too-large" });
  });

  it("recolle un caractère coupé entre deux morceaux", async () => {
    const bytes = new TextEncoder().encode("é");
    const request = requestWith(
      new ReadableStream({
        start(controller) {
          controller.enqueue(bytes.slice(0, 1));
          controller.enqueue(bytes.slice(1));
          controller.close();
        },
      }),
    );

    await expect(readLimitedBody(request, 100)).resolves.toEqual({ ok: true, text: "é" });
  });

  it("renvoie un texte vide sans corps", async () => {
    await expect(readLimitedBody(requestWith(null), 100)).resolves.toEqual({ ok: true, text: "" });
  });

  it("renvoie unreadable si le flux du corps échoue, par exemple après une déconnexion", async () => {
    const request = requestWith(
      new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('{"question":'));
          controller.error(new Error("connexion coupée"));
        },
      }),
    );

    await expect(readLimitedBody(request, 100)).resolves.toEqual({
      ok: false,
      error: "unreadable",
    });
  });
});
