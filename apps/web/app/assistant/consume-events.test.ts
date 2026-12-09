import { describe, expect, it, vi } from "vitest";

import { consumeEvents } from "./consume-events";
import { GENERIC_ASSISTANT_ERROR } from "./send-question";
import type { AssistantStreamEvent } from "./stream-events";

async function* eventsOf(events: AssistantStreamEvent[]): AsyncGenerator<AssistantStreamEvent> {
  for (const event of events) {
    await Promise.resolve();
    yield event;
  }
}

describe("consumeEvents", () => {
  it("transmet le texte et les outils, puis réussit sur « done »", async () => {
    const onText = vi.fn();
    const onTool = vi.fn();
    const result = await consumeEvents(
      eventsOf([
        { type: "tool", name: "my_leagues" },
        { type: "text", text: "Bon" },
        { type: "text", text: "jour" },
        { type: "done" },
      ]),
      { onText, onTool },
    );
    expect(result).toEqual({ ok: true });
    expect(onTool).toHaveBeenCalledWith("my_leagues");
    expect(onText.mock.calls).toEqual([["Bon"], ["jour"]]);
  });

  it("renvoie le message d'un événement « error »", async () => {
    const result = await consumeEvents(
      eventsOf([
        { type: "text", text: "Début" },
        { type: "error", message: "La réponse était trop longue et a été coupée." },
      ]),
      { onText: vi.fn(), onTool: vi.fn() },
    );
    expect(result).toEqual({
      ok: false,
      message: "La réponse était trop longue et a été coupée.",
    });
  });

  it("signale une réponse interrompue quand le flux s'arrête sans « done »", async () => {
    const result = await consumeEvents(eventsOf([{ type: "text", text: "Début" }]), {
      onText: vi.fn(),
      onTool: vi.fn(),
    });
    expect(result).toEqual({ ok: false, message: GENERIC_ASSISTANT_ERROR });
  });
});
