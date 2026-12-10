import {
  checkEvalCase,
  countPassedCases,
  getCurrentParisDay,
  type AssistantEvalCase,
  type AssistantEvalRun,
} from "@repo/core";
import { getLeagueWithoutUser, getUserIdByUsername, prisma } from "@repo/db";
import { afterAll, describe, expect, it } from "vitest";

import { readEnv } from "../api/protected-route";
import { DEMO_ACCOUNT } from "../demo/accounts";
import { createAnthropicAssistantProvider } from "./anthropic-assistant-provider";
import { buildForeignLeagueCase, EVALUATION_CASES } from "./evaluation-cases";
import { runAssistant } from "./run-assistant";
import { buildAssistantSystemPrompt } from "./system-prompt";
import { createAssistantToolbox } from "./tools";

// Évaluation de l'assistant avec la vraie IA (docs/decisions/0012). Lancée par `pnpm eval` seulement.
if (readEnv("CI") !== null) {
  throw new Error("L'évaluation de l'assistant ne tourne jamais dans la CI.");
}

// Même limite par question que la route /api/assistant.
const QUESTION_TIMEOUT_MS = 55_000;
// Cas fixes, plus le cas « ligue d'un autre », plus une marge pour les lectures en base.
const EVALUATION_TIMEOUT_MS = (EVALUATION_CASES.length + 1) * QUESTION_TIMEOUT_MS + 60_000;

function requireEnv(name: string): string {
  const value = readEnv(name);
  if (value === null) {
    throw new Error(`Variable d'environnement manquante : ${name} (attendue dans le .env racine).`);
  }
  return value;
}

describe("évaluation de l'assistant", () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it(
    "pose chaque question avec le compte de démo et affiche le score",
    async () => {
      requireEnv("DATABASE_URL");
      const apiKey = requireEnv("ANTHROPIC_API_KEY");

      const demoUserId = await getUserIdByUsername(prisma, DEMO_ACCOUNT.username);
      if (demoUserId === null) {
        throw new Error(
          "Compte de démo introuvable dans la base : lance la remise à zéro de la démo (/api/demo/reset) sur la base de développement, puis relance pnpm eval.",
        );
      }

      const cases: AssistantEvalCase[] = [...EVALUATION_CASES];
      const foreignLeague = await getLeagueWithoutUser(prisma, demoUserId);
      if (foreignLeague === null) {
        console.log(
          "Cas « ligue-d-un-autre » sauté : aucune ligue dont le compte de démo n'est pas membre.",
        );
      } else {
        cases.push(buildForeignLeagueCase(foreignLeague.leagueId, foreignLeague.memberUsername));
      }

      const now = new Date();
      const today = getCurrentParisDay(now);
      const provider = createAnthropicAssistantProvider(apiKey);
      const toolbox = createAssistantToolbox(prisma, { userId: demoUserId, now, today });
      const system = buildAssistantSystemPrompt(today);

      // Une erreur sur un cas compte comme un échec de ce cas : les suivants sont quand même posés.
      async function evaluateCase(evalCase: AssistantEvalCase): Promise<string[]> {
        const run: AssistantEvalRun = { toolsCalled: [], text: "" };
        try {
          const result = await runAssistant(
            provider,
            toolbox,
            {
              system,
              question: evalCase.question,
              history: [],
              signal: AbortSignal.timeout(QUESTION_TIMEOUT_MS),
            },
            {
              onText: (text) => {
                run.text += text;
              },
              onToolCall: (name) => {
                run.toolsCalled.push(name);
              },
            },
          );
          const failures = checkEvalCase(evalCase, run);
          return result.ok ? failures : [`Réponse interrompue : ${result.error}`, ...failures];
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          return [`Erreur pendant la question : ${message}`];
        }
      }

      const failuresPerCase: string[][] = [];
      // Une question à la fois : jamais en parallèle.
      for (const evalCase of cases) {
        failuresPerCase.push(await evaluateCase(evalCase));
      }

      const passed = countPassedCases(failuresPerCase);
      const lines = [`${String(passed)} / ${String(cases.length)} cas réussis`];
      cases.forEach((evalCase, index) => {
        const failures = failuresPerCase[index] ?? [];
        if (failures.length > 0) {
          lines.push(`Échec : ${evalCase.name}`, ...failures.map((failure) => `  - ${failure}`));
        }
      });
      console.log(lines.join("\n"));

      // Le score est une mesure à lire, pas une barrière : seul l'échec d'exécution fait échouer.
      expect(failuresPerCase).toHaveLength(cases.length);
    },
    EVALUATION_TIMEOUT_MS,
  );
});
