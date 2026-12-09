import {
  ASSISTANT_HISTORY_MAX_MESSAGES,
  ASSISTANT_MAX_TOOL_CALLS,
  type AssistantMessage,
} from "@repo/core";
import { describe, expect, it, vi } from "vitest";

import type {
  AssistantConversation,
  AssistantProvider,
  AssistantToolResult,
  AssistantTurn,
} from "./assistant-provider";
import { runAssistant } from "./run-assistant";
import type { AssistantToolbox } from "./tools";

interface ScriptedTurn {
  texts?: string[];
  turn: AssistantTurn;
}

type NextInput = Parameters<AssistantConversation["next"]>[0];

// Faux fournisseur : chaque tour renvoie la réponse prévue par le test, dans l'ordre.
function createFakeProvider(script: ScriptedTurn[] | ((index: number) => ScriptedTurn)) {
  const calls: NextInput[] = [];
  let receivedMessages: AssistantMessage[] = [];
  const provider: AssistantProvider = {
    model: "fake-model",
    startConversation({ messages }) {
      receivedMessages = messages;
      return {
        next(input, onText) {
          const index = calls.length;
          calls.push(input);
          const step = typeof script === "function" ? script(index) : script[index];
          if (step === undefined) {
            throw new Error(`Tour ${String(index)} non prévu par le test`);
          }
          for (const text of step.texts ?? []) {
            onText(text);
          }
          return Promise.resolve(step.turn);
        },
      };
    },
  };
  return { provider, calls, getMessages: () => receivedMessages };
}

function createFakeToolbox() {
  const execute = vi.fn<AssistantToolbox["execute"]>((name) =>
    Promise.resolve({ content: JSON.stringify({ tool: name }), isError: false }),
  );
  const toolbox: AssistantToolbox = { definitions: [], execute };
  return { toolbox, execute };
}

function toolTurn(...names: string[]): AssistantTurn {
  return {
    stopReason: "tool_use",
    toolCalls: names.map((name, index) => ({ id: `call-${String(index)}`, name, input: {} })),
  };
}

const END: AssistantTurn = { stopReason: "end", toolCalls: [] };

function run(
  provider: AssistantProvider,
  toolbox: AssistantToolbox,
  history: AssistantMessage[] = [],
) {
  const events = {
    onText: vi.fn<(text: string) => void>(),
    onToolCall: vi.fn<(name: string) => void>(),
  };
  const promise = runAssistant(
    provider,
    toolbox,
    {
      system: "consignes",
      question: "Qui est premier ?",
      history,
      signal: new AbortController().signal,
    },
    events,
  );
  return { promise, events };
}

describe("runAssistant", () => {
  it("transmet le texte de la réponse dans l'ordre et s'arrête sans outil demandé", async () => {
    const { provider, calls } = createFakeProvider([{ texts: ["Bon", "jour"], turn: END }]);
    const { toolbox, execute } = createFakeToolbox();

    const { promise, events } = run(provider, toolbox);

    await expect(promise).resolves.toEqual({ ok: true });
    expect(events.onText.mock.calls).toEqual([["Bon"], ["jour"]]);
    expect(execute).not.toHaveBeenCalled();
    expect(calls).toEqual([{ toolResults: [], allowTools: true }]);
  });

  it("exécute les outils demandés et renvoie leurs résultats au tour suivant", async () => {
    const { provider, calls } = createFakeProvider([
      { turn: toolTurn("my_leagues") },
      { texts: ["Réponse"], turn: END },
    ]);
    const { toolbox, execute } = createFakeToolbox();

    const { promise, events } = run(provider, toolbox);

    await expect(promise).resolves.toEqual({ ok: true });
    expect(execute).toHaveBeenCalledWith("my_leagues", {});
    expect(events.onToolCall).toHaveBeenCalledWith("my_leagues");
    expect(calls[1]?.toolResults).toEqual([
      { toolCallId: "call-0", content: JSON.stringify({ tool: "my_leagues" }), isError: false },
    ]);
  });

  it("renvoie à l'IA l'erreur d'un outil, sans interrompre la boucle", async () => {
    const { provider, calls } = createFakeProvider([
      { turn: toolTurn("team_stats") },
      { turn: END },
    ]);
    const { toolbox, execute } = createFakeToolbox();
    execute.mockResolvedValueOnce({ content: '{"error":"Équipe introuvable."}', isError: true });

    const { promise } = run(provider, toolbox);

    await expect(promise).resolves.toEqual({ ok: true });
    expect(calls[1]?.toolResults[0]?.isError).toBe(true);
  });

  it("arrête les appels d'outils à la limite de canCallTool et interdit les outils au dernier tour", async () => {
    // L'IA redemande un outil à chaque tour tant qu'on le lui permet.
    const { provider, calls } = createFakeProvider((index) =>
      index < ASSISTANT_MAX_TOOL_CALLS ? { turn: toolTurn("teams") } : { turn: END },
    );
    const { toolbox, execute } = createFakeToolbox();

    const { promise } = run(provider, toolbox);

    await expect(promise).resolves.toEqual({ ok: true });
    expect(execute).toHaveBeenCalledTimes(ASSISTANT_MAX_TOOL_CALLS);
    expect(calls.at(-1)?.allowTools).toBe(false);
    expect(calls.slice(0, -1).every((call) => call.allowTools)).toBe(true);
  });

  it("refuse les appels au-delà de la limite dans un même tour, avec une erreur pour l'IA", async () => {
    const names = Array.from({ length: ASSISTANT_MAX_TOOL_CALLS + 2 }, () => "teams");
    const { provider, calls } = createFakeProvider([{ turn: toolTurn(...names) }, { turn: END }]);
    const { toolbox, execute } = createFakeToolbox();

    const { promise } = run(provider, toolbox);

    await expect(promise).resolves.toEqual({ ok: true });
    expect(execute).toHaveBeenCalledTimes(ASSISTANT_MAX_TOOL_CALLS);
    const results: AssistantToolResult[] = calls[1]?.toolResults ?? [];
    expect(results).toHaveLength(names.length);
    expect(results.filter((result) => result.isError)).toHaveLength(2);
  });

  it("abandonne si l'IA demande encore des outils alors qu'ils sont interdits", async () => {
    const { provider, calls } = createFakeProvider(() => ({ turn: toolTurn("teams") }));
    const { toolbox } = createFakeToolbox();

    const { promise } = run(provider, toolbox);

    await expect(promise).resolves.toEqual({ ok: false, error: "too-many-turns" });
    expect(calls).toHaveLength(ASSISTANT_MAX_TOOL_CALLS + 1);
  });

  it("signale une réponse refusée ou coupée", async () => {
    const refused = createFakeProvider([{ turn: { stopReason: "refusal", toolCalls: [] } }]);
    const truncated = createFakeProvider([{ turn: { stopReason: "max_tokens", toolCalls: [] } }]);

    await expect(run(refused.provider, createFakeToolbox().toolbox).promise).resolves.toEqual({
      ok: false,
      error: "refused",
    });
    await expect(run(truncated.provider, createFakeToolbox().toolbox).promise).resolves.toEqual({
      ok: false,
      error: "truncated",
    });
  });

  it("coupe l'historique avec trimConversation et ajoute la question à la fin", async () => {
    const history: AssistantMessage[] = Array.from({ length: 15 }, (_, index) => ({
      role: index % 2 === 0 ? "user" : "assistant",
      content: `message ${String(index)}`,
    }));
    const { provider, getMessages } = createFakeProvider([{ turn: END }]);

    await run(provider, createFakeToolbox().toolbox, history).promise;

    const messages = getMessages();
    expect(messages.at(-1)).toEqual({ role: "user", content: "Qui est premier ?" });
    expect(messages.length).toBeLessThanOrEqual(ASSISTANT_HISTORY_MAX_MESSAGES + 1);
    expect(messages[0]?.role).toBe("user");
  });
});
