import { describe, expect, it } from "vitest";

import { parseStreamEvent } from "./parse-stream-event";

describe("parseStreamEvent", () => {
  it("lit les quatre types d'événements", () => {
    expect(parseStreamEvent('{"type":"text","text":"Bonjour"}')).toEqual({
      type: "text",
      text: "Bonjour",
    });
    expect(parseStreamEvent('{"type":"tool","name":"league_ranking"}')).toEqual({
      type: "tool",
      name: "league_ranking",
    });
    expect(parseStreamEvent('{"type":"error","message":"Oups"}')).toEqual({
      type: "error",
      message: "Oups",
    });
    expect(parseStreamEvent('{"type":"done"}')).toEqual({ type: "done" });
  });

  it("refuse un outil inconnu", () => {
    expect(parseStreamEvent('{"type":"tool","name":"delete_league"}')).toBeNull();
  });

  it("refuse un JSON invalide", () => {
    expect(parseStreamEvent('{"type":"text"')).toBeNull();
  });

  it("refuse un événement incomplet ou inconnu", () => {
    expect(parseStreamEvent('{"type":"text"}')).toBeNull();
    expect(parseStreamEvent('{"type":"ping"}')).toBeNull();
  });
});
