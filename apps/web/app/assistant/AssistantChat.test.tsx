import { ASSISTANT_QUESTION_MAX_LENGTH } from "@repo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { AssistantChat } from "./AssistantChat";
import { SUGGESTED_QUESTIONS } from "./SuggestedQuestions";

describe("AssistantChat", () => {
  const html = renderToStaticMarkup(<AssistantChat />);

  it("propose les questions d'exemple quand la conversation est vide", () => {
    for (const question of SUGGESTED_QUESTIONS) {
      expect(html).toContain(question.replaceAll("'", "&#x27;"));
    }
  });

  it("relie le libellé et le compteur au champ de question", () => {
    expect(html).toContain('for="field-question"');
    expect(html).toContain('id="field-question"');
    expect(html).toContain('aria-describedby="field-question-hint"');
    expect(html).toContain(`0 / ${String(ASSISTANT_QUESTION_MAX_LENGTH)} caractères`);
    expect(html).toContain(`maxLength="${String(ASSISTANT_QUESTION_MAX_LENGTH)}"`);
  });

  it("annonce la conversation aux lecteurs d'écran", () => {
    expect(html).toContain('aria-live="polite"');
  });

  it("désactive l'envoi tant que la question est vide", () => {
    expect(html).toMatch(/<button type="submit"[^>]*disabled/);
  });
});
