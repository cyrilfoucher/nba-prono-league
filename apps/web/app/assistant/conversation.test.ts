import { ASSISTANT_HISTORY_INPUT_MAX_MESSAGES, ASSISTANT_MESSAGE_MAX_LENGTH } from "@repo/core";
import { describe, expect, it } from "vitest";

import { buildHistory, type ConversationMessage } from "./conversation";

let nextId = 0;

function exchange(
  question: string,
  answer: string,
  status: ConversationMessage["status"] = "done",
): ConversationMessage[] {
  return [
    { id: nextId++, role: "user", content: question, status: "done" },
    { id: nextId++, role: "assistant", content: answer, status },
  ];
}

describe("buildHistory", () => {
  it("renvoie les échanges terminés, dans l'ordre", () => {
    expect(buildHistory([...exchange("Q1", "R1"), ...exchange("Q2", "R2")])).toEqual([
      { role: "user", content: "Q1" },
      { role: "assistant", content: "R1" },
      { role: "user", content: "Q2" },
      { role: "assistant", content: "R2" },
    ]);
  });

  it("écarte une réponse interrompue et sa question", () => {
    expect(
      buildHistory([...exchange("Q1", "R1 coupée", "failed"), ...exchange("Q2", "R2")]),
    ).toEqual([
      { role: "user", content: "Q2" },
      { role: "assistant", content: "R2" },
    ]);
  });

  it("écarte une réponse vide et sa question", () => {
    expect(buildHistory(exchange("Q1", "   "))).toEqual([]);
  });

  it("écarte la question en cours, sans réponse terminée", () => {
    expect(buildHistory(exchange("Q1", "début", "streaming"))).toEqual([]);
  });

  it("coupe une réponse plus longue que la limite de la route", () => {
    const history = buildHistory(exchange("Q1", "a".repeat(ASSISTANT_MESSAGE_MAX_LENGTH + 50)));
    expect(history[1]).toEqual({
      role: "assistant",
      content: "a".repeat(ASSISTANT_MESSAGE_MAX_LENGTH),
    });
  });

  it("coupe après avoir retiré les espaces, pour ne jamais envoyer un message vide", () => {
    const answer = `${" ".repeat(ASSISTANT_MESSAGE_MAX_LENGTH)}Réponse`;
    expect(buildHistory(exchange("Q1", answer))[1]).toEqual({
      role: "assistant",
      content: "Réponse",
    });
  });

  it("ne coupe pas un emoji en deux", () => {
    // L'emoji (2 unités UTF-16) commence à la position 1999 : la coupe tomberait au milieu.
    const answer = `${"a".repeat(ASSISTANT_MESSAGE_MAX_LENGTH - 1)}🏀 fin`;
    const content = buildHistory(exchange("Q1", answer))[1]?.content ?? "";
    expect(content).toBe("a".repeat(ASSISTANT_MESSAGE_MAX_LENGTH - 1));
    expect(content.length).toBeLessThanOrEqual(ASSISTANT_MESSAGE_MAX_LENGTH);
    expect(content.trim()).not.toBe("");
    // encodeURIComponent lève une erreur sur une moitié d'emoji isolée.
    expect(() => encodeURIComponent(content)).not.toThrow();
  });

  it("garde seulement les derniers messages acceptés par la route", () => {
    const messages = Array.from({ length: ASSISTANT_HISTORY_INPUT_MAX_MESSAGES }, (_, index) =>
      exchange(`Q${String(index)}`, `R${String(index)}`),
    ).flat();
    const history = buildHistory(messages);
    expect(history).toHaveLength(ASSISTANT_HISTORY_INPUT_MAX_MESSAGES);
    expect(history.at(-1)).toEqual({
      role: "assistant",
      content: `R${String(ASSISTANT_HISTORY_INPUT_MAX_MESSAGES - 1)}`,
    });
  });
});
