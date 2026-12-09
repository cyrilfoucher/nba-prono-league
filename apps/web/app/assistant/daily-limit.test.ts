import { ASSISTANT_DAILY_QUESTION_LIMIT, ASSISTANT_DEMO_DAILY_QUESTION_LIMIT } from "@repo/core";
import { countAssistantQuestion, prisma } from "@repo/db";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { consumeDailyQuestion, getDailyLimitMessage } from "./daily-limit";

// La fabrique remplace tout le module : le vrai client Prisma n'est jamais chargé.
vi.mock("@repo/db", () => ({ prisma: {}, countAssistantQuestion: vi.fn() }));

const TODAY = "2026-12-09";
const PLAYER = { id: "user-1", isDemo: false };
const DEMO = { id: "demo-1", isDemo: true };

beforeEach(() => {
  vi.mocked(countAssistantQuestion).mockReset();
});

describe("consumeDailyQuestion", () => {
  it("compte la question du joueur pour le jour donné", async () => {
    vi.mocked(countAssistantQuestion).mockResolvedValue(1);

    await expect(consumeDailyQuestion(prisma, PLAYER, TODAY)).resolves.toBeNull();
    expect(countAssistantQuestion).toHaveBeenCalledWith(prisma, "user-1", TODAY);
  });

  it("autorise la dernière question permise : le total renvoyé l'inclut déjà", async () => {
    vi.mocked(countAssistantQuestion).mockResolvedValue(ASSISTANT_DAILY_QUESTION_LIMIT);

    await expect(consumeDailyQuestion(prisma, PLAYER, TODAY)).resolves.toBeNull();
  });

  it("refuse la question suivante avec la limite des joueurs", async () => {
    vi.mocked(countAssistantQuestion).mockResolvedValue(ASSISTANT_DAILY_QUESTION_LIMIT + 1);

    await expect(consumeDailyQuestion(prisma, PLAYER, TODAY)).resolves.toBe(
      getDailyLimitMessage(ASSISTANT_DAILY_QUESTION_LIMIT),
    );
  });

  it("applique la limite du compte de démo, plus haute", async () => {
    vi.mocked(countAssistantQuestion).mockResolvedValue(ASSISTANT_DAILY_QUESTION_LIMIT + 1);
    await expect(consumeDailyQuestion(prisma, DEMO, TODAY)).resolves.toBeNull();

    vi.mocked(countAssistantQuestion).mockResolvedValue(ASSISTANT_DEMO_DAILY_QUESTION_LIMIT + 1);
    await expect(consumeDailyQuestion(prisma, DEMO, TODAY)).resolves.toBe(
      getDailyLimitMessage(ASSISTANT_DEMO_DAILY_QUESTION_LIMIT),
    );
  });
});

describe("getDailyLimitMessage", () => {
  it("indique la limite atteinte", () => {
    expect(getDailyLimitMessage(20)).toBe(
      "Limite de 20 questions par jour atteinte. Nouvel essai possible demain.",
    );
  });
});
