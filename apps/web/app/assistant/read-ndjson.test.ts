import { describe, expect, it, vi } from "vitest";

import { readNdjsonLines } from "./read-ndjson";

function streamOf(chunks: Uint8Array[]): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(chunk);
      }
      controller.close();
    },
  });
}

const encoder = new TextEncoder();

async function collect(chunks: Uint8Array[]): Promise<string[]> {
  const lines: string[] = [];
  for await (const line of readNdjsonLines(streamOf(chunks))) {
    lines.push(line);
  }
  return lines;
}

describe("readNdjsonLines", () => {
  it("renvoie chaque ligne d'un morceau qui en contient plusieurs", async () => {
    expect(await collect([encoder.encode('{"a":1}\n{"b":2}\n')])).toEqual(['{"a":1}', '{"b":2}']);
  });

  it("recolle une ligne coupée entre deux morceaux", async () => {
    expect(await collect([encoder.encode('{"type":"te'), encoder.encode('xt"}\n')])).toEqual([
      '{"type":"text"}',
    ]);
  });

  it("recolle une lettre accentuée coupée entre deux morceaux", async () => {
    const bytes = encoder.encode('{"text":"é"}\n');
    const split = bytes.indexOf(0xc3) + 1;
    expect(await collect([bytes.slice(0, split), bytes.slice(split)])).toEqual(['{"text":"é"}']);
  });

  it("renvoie la dernière ligne même sans retour à la ligne final", async () => {
    expect(await collect([encoder.encode('{"a":1}\n{"b":2}')])).toEqual(['{"a":1}', '{"b":2}']);
  });

  it("ignore les lignes vides", async () => {
    expect(await collect([encoder.encode('\n{"a":1}\n\n  \n')])).toEqual(['{"a":1}']);
  });

  it("annule le flux quand la lecture s'arrête avant la fin", async () => {
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode('{"a":1}\n{"b":2}\n'));
      },
      cancel,
    });
    for await (const line of readNdjsonLines(body)) {
      expect(line).toBe('{"a":1}');
      break;
    }
    expect(cancel).toHaveBeenCalledOnce();
  });

  it("n'annule pas un flux lu jusqu'au bout", async () => {
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode('{"a":1}\n'));
        controller.close();
      },
      cancel,
    });
    const lines: string[] = [];
    for await (const line of readNdjsonLines(body)) {
      lines.push(line);
    }
    expect(lines).toEqual(['{"a":1}']);
    expect(cancel).not.toHaveBeenCalled();
  });
});
