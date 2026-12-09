import { describe, expect, it } from "vitest";
import {
  ASSISTANT_DAILY_QUESTION_LIMIT,
  ASSISTANT_DEMO_DAILY_QUESTION_LIMIT,
  ASSISTANT_HISTORY_INPUT_MAX_MESSAGES,
  ASSISTANT_HISTORY_MAX_MESSAGES,
  ASSISTANT_MAX_TOOL_CALLS,
  ASSISTANT_MESSAGE_MAX_LENGTH,
  ASSISTANT_QUESTION_MAX_LENGTH,
  type AssistantMessage,
  assistantHistorySchema,
  assistantMessageSchema,
  assistantQuestionSchema,
  canCallTool,
  gamesOfDayToolInputSchema,
  hasReachedDailyQuestionLimit,
  leagueRankingToolInputSchema,
  myLeaguesToolInputSchema,
  standingsToolInputSchema,
  teamStatsToolInputSchema,
  teamsToolInputSchema,
  trimConversation,
} from "./assistant-rules";

// Identifiant de ligue au format cuid, comme ceux générés par Prisma.
const LEAGUE_ID = "cmj0000000000000000000001";

// Historique qui alterne question et réponse, numérotées pour suivre la coupe.
function conversation(length: number, firstRole: AssistantMessage["role"] = "user") {
  const otherRole = firstRole === "user" ? "assistant" : "user";
  return Array.from({ length }, (_, index): AssistantMessage => ({
    role: index % 2 === 0 ? firstRole : otherRole,
    content: `message ${String(index + 1)}`,
  }));
}

describe("assistantQuestionSchema", () => {
  it("accepte une question et retire les espaces autour", () => {
    expect(assistantQuestionSchema.parse("  Qui joue ce soir ?  ")).toBe("Qui joue ce soir ?");
  });

  it("refuse une question vide", () => {
    const result = assistantQuestionSchema.safeParse("");
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe("La question est vide");
  });

  it("refuse une question faite uniquement d'espaces", () => {
    const result = assistantQuestionSchema.safeParse(" \n\t  ");
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe("La question est vide");
  });

  it("accepte une question d'un seul caractère", () => {
    expect(assistantQuestionSchema.parse("?")).toBe("?");
  });

  it("accepte exactement la longueur maximale", () => {
    const question = "a".repeat(ASSISTANT_QUESTION_MAX_LENGTH);
    expect(assistantQuestionSchema.parse(question)).toBe(question);
  });

  it("refuse un caractère de plus que la longueur maximale", () => {
    const result = assistantQuestionSchema.safeParse("a".repeat(ASSISTANT_QUESTION_MAX_LENGTH + 1));
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe(
      `La question ne peut pas dépasser ${String(ASSISTANT_QUESTION_MAX_LENGTH)} caractères`,
    );
  });

  it("mesure la longueur après avoir retiré les espaces", () => {
    const question = `   ${"a".repeat(ASSISTANT_QUESTION_MAX_LENGTH)}   `;
    expect(assistantQuestionSchema.safeParse(question).success).toBe(true);
  });

  it("refuse ce qui n'est pas une chaîne", () => {
    expect(assistantQuestionSchema.safeParse(null).success).toBe(false);
    expect(assistantQuestionSchema.safeParse(undefined).success).toBe(false);
    expect(assistantQuestionSchema.safeParse(42).success).toBe(false);
  });
});

describe("gamesOfDayToolInputSchema", () => {
  it("accepte une date AAAA-MM-JJ", () => {
    expect(gamesOfDayToolInputSchema.parse({ date: "2026-11-22" })).toEqual({
      date: "2026-11-22",
    });
  });

  it("refuse les autres formats de date", () => {
    for (const date of ["22/11/2026", "2026-11-22T20:30:00.000Z", "2026-1-2", "demain", ""]) {
      expect(gamesOfDayToolInputSchema.safeParse({ date }).success).toBe(false);
    }
  });

  it("refuse une date qui n'existe pas", () => {
    expect(gamesOfDayToolInputSchema.safeParse({ date: "2026-02-30" }).success).toBe(false);
    expect(gamesOfDayToolInputSchema.safeParse({ date: "2026-13-01" }).success).toBe(false);
  });

  it("renvoie le message prévu pour une date invalide", () => {
    const result = gamesOfDayToolInputSchema.safeParse({ date: "22/11/2026" });
    expect(result.error?.issues[0]?.message).toBe("La date doit être au format AAAA-MM-JJ");
  });

  it("refuse une date absente, null ou d'un autre type", () => {
    expect(gamesOfDayToolInputSchema.safeParse({}).success).toBe(false);
    expect(gamesOfDayToolInputSchema.safeParse({ date: null }).success).toBe(false);
    expect(gamesOfDayToolInputSchema.safeParse({ date: 20261122 }).success).toBe(false);
  });
});

describe("leagueRankingToolInputSchema", () => {
  it("accepte un identifiant cuid", () => {
    expect(leagueRankingToolInputSchema.parse({ leagueId: LEAGUE_ID })).toEqual({
      leagueId: LEAGUE_ID,
    });
  });

  it("refuse un identifiant qui n'est pas un cuid", () => {
    for (const leagueId of ["", "12", "ligue-des-amis", "xmj0000000000000000000001"]) {
      const result = leagueRankingToolInputSchema.safeParse({ leagueId });
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.message).toBe("Identifiant de ligue invalide");
    }
  });

  it("refuse un identifiant absent, null ou numérique", () => {
    expect(leagueRankingToolInputSchema.safeParse({}).success).toBe(false);
    expect(leagueRankingToolInputSchema.safeParse({ leagueId: null }).success).toBe(false);
    expect(leagueRankingToolInputSchema.safeParse({ leagueId: 1 }).success).toBe(false);
  });
});

describe("teamStatsToolInputSchema", () => {
  const INT32_MESSAGE = "L'identifiant d'équipe doit être un entier de 32 bits";

  it("accepte un identifiant d'équipe entier positif", () => {
    // 1 : identifiant réel d'Atlanta Hawks dans BALLDONTLIE.
    expect(teamStatsToolInputSchema.parse({ teamId: 1 })).toEqual({ teamId: 1 });
  });

  it("refuse 0 et les nombres négatifs", () => {
    for (const teamId of [0, -1]) {
      const result = teamStatsToolInputSchema.safeParse({ teamId });
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.message).toBe("L'identifiant d'équipe doit être positif");
    }
  });

  it("refuse un nombre décimal", () => {
    const result = teamStatsToolInputSchema.safeParse({ teamId: 1.5 });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe(INT32_MESSAGE);
  });

  it("refuse un identifiant écrit en texte, absent ou null", () => {
    expect(teamStatsToolInputSchema.safeParse({ teamId: "1" }).success).toBe(false);
    expect(teamStatsToolInputSchema.safeParse({}).success).toBe(false);
    expect(teamStatsToolInputSchema.safeParse({ teamId: null }).success).toBe(false);
  });

  it("refuse les valeurs extrêmes qui ne sont pas des entiers sûrs", () => {
    for (const teamId of [Number.POSITIVE_INFINITY, Number.NaN, Number.MAX_SAFE_INTEGER + 1]) {
      const result = teamStatsToolInputSchema.safeParse({ teamId });
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.message).toBe(INT32_MESSAGE);
    }
  });

  it("accepte le plus grand entier 32 bits", () => {
    expect(teamStatsToolInputSchema.parse({ teamId: 2_147_483_647 })).toEqual({
      teamId: 2_147_483_647,
    });
  });

  it("refuse un entier au-delà de 32 bits", () => {
    const result = teamStatsToolInputSchema.safeParse({ teamId: 2_147_483_648 });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.code).toBe("too_big");
    expect(result.error?.issues[0]?.message).toBe(INT32_MESSAGE);
  });
});

describe("assistantMessageSchema", () => {
  it("accepte un message de l'utilisateur et un de l'assistant", () => {
    for (const role of ["user", "assistant"] as const) {
      expect(assistantMessageSchema.parse({ role, content: "Bonjour" })).toEqual({
        role,
        content: "Bonjour",
      });
    }
  });

  it("retire les espaces autour du contenu", () => {
    expect(assistantMessageSchema.parse({ role: "user", content: "  Bonjour \n" })).toEqual({
      role: "user",
      content: "Bonjour",
    });
  });

  it("refuse un autre rôle", () => {
    for (const role of ["system", "tool", "", null]) {
      expect(assistantMessageSchema.safeParse({ role, content: "Bonjour" }).success).toBe(false);
    }
  });

  it("refuse un contenu vide ou fait uniquement d'espaces", () => {
    for (const content of ["", "   ", "\n\t"]) {
      const result = assistantMessageSchema.safeParse({ role: "user", content });
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.message).toBe("Le message est vide");
    }
  });

  it("accepte exactement la longueur maximale et refuse un caractère de plus", () => {
    const atLimit = "a".repeat(ASSISTANT_MESSAGE_MAX_LENGTH);
    expect(assistantMessageSchema.safeParse({ role: "assistant", content: atLimit }).success).toBe(
      true,
    );

    const result = assistantMessageSchema.safeParse({
      role: "assistant",
      content: `${atLimit}a`,
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe(
      `Le message ne doit pas dépasser ${String(ASSISTANT_MESSAGE_MAX_LENGTH)} caractères`,
    );
  });

  it("refuse un contenu absent ou null", () => {
    expect(assistantMessageSchema.safeParse({ role: "user" }).success).toBe(false);
    expect(assistantMessageSchema.safeParse({ role: "user", content: null }).success).toBe(false);
  });
});

describe("assistantHistorySchema", () => {
  it("accepte un historique vide", () => {
    expect(assistantHistorySchema.parse([])).toEqual([]);
  });

  it("accepte exactement le nombre maximal de messages", () => {
    const history = conversation(ASSISTANT_HISTORY_INPUT_MAX_MESSAGES);
    expect(assistantHistorySchema.parse(history)).toEqual(history);
  });

  it("refuse un message de plus que le maximum", () => {
    const result = assistantHistorySchema.safeParse(
      conversation(ASSISTANT_HISTORY_INPUT_MAX_MESSAGES + 1),
    );
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe(
      `L'historique contient au plus ${String(ASSISTANT_HISTORY_INPUT_MAX_MESSAGES)} messages`,
    );
  });

  it("refuse l'historique entier si un seul message est invalide", () => {
    const history = [...conversation(3), { role: "user", content: "   " }];
    const result = assistantHistorySchema.safeParse(history);
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual([3, "content"]);
  });

  it("refuse ce qui n'est pas un tableau", () => {
    expect(assistantHistorySchema.safeParse(null).success).toBe(false);
    expect(assistantHistorySchema.safeParse({ role: "user", content: "Bonjour" }).success).toBe(
      false,
    );
  });
});

describe("trimConversation", () => {
  it("renvoie un tableau vide pour un historique vide", () => {
    expect(trimConversation([])).toEqual([]);
  });

  it("garde tout un historique plus court que la limite", () => {
    const history = conversation(4);
    expect(trimConversation(history)).toEqual(history);
  });

  it("garde tout un historique qui fait exactement la limite", () => {
    const history = conversation(ASSISTANT_HISTORY_MAX_MESSAGES);
    expect(trimConversation(history)).toEqual(history);
  });

  it("garde les derniers messages quand la coupe tombe sur une question", () => {
    // 12 messages : la coupe garde les messages 3 à 12, le 3 est une question.
    const history = conversation(ASSISTANT_HISTORY_MAX_MESSAGES + 2);
    const trimmed = trimConversation(history);
    expect(trimmed).toHaveLength(ASSISTANT_HISTORY_MAX_MESSAGES);
    expect(trimmed).toEqual(history.slice(-ASSISTANT_HISTORY_MAX_MESSAGES));
    expect(trimmed[0]).toEqual({ role: "user", content: "message 3" });
  });

  it("retire la réponse de l'assistant laissée en tête par la coupe", () => {
    // 11 messages : la coupe garde les messages 2 à 11, le 2 est une réponse de l'IA.
    const history = conversation(ASSISTANT_HISTORY_MAX_MESSAGES + 1);
    const trimmed = trimConversation(history);
    expect(trimmed).toHaveLength(ASSISTANT_HISTORY_MAX_MESSAGES - 1);
    expect(trimmed[0]).toEqual({ role: "user", content: "message 3" });
    expect(trimmed.at(-1)).toEqual(history.at(-1));
  });

  it("retire aussi une réponse de l'assistant en tête d'un historique court", () => {
    const history = conversation(3, "assistant");
    expect(trimConversation(history)).toEqual(history.slice(1));
  });

  it("renvoie un tableau vide pour une seule réponse de l'assistant", () => {
    expect(trimConversation([{ role: "assistant", content: "Bonjour" }])).toEqual([]);
  });

  it("retire toutes les réponses de l'assistant qui précèdent le premier message du joueur", () => {
    const history: AssistantMessage[] = [
      { role: "assistant", content: "réponse 1" },
      { role: "assistant", content: "réponse 2" },
      ...conversation(3),
    ];
    const trimmed = trimConversation(history);
    expect(trimmed).toEqual(conversation(3));
    expect(trimmed[0]).toEqual({ role: "user", content: "message 1" });
  });

  it("retire deux réponses de l'assistant laissées en tête par la coupe", () => {
    // 12 messages : la coupe garde les 10 derniers, qui commencent par deux réponses de l'IA.
    const history: AssistantMessage[] = [
      { role: "user", content: "ancienne question 1" },
      { role: "user", content: "ancienne question 2" },
      { role: "assistant", content: "réponse 1" },
      { role: "assistant", content: "réponse 2" },
      ...conversation(ASSISTANT_HISTORY_MAX_MESSAGES - 2),
    ];
    expect(trimConversation(history)).toEqual(conversation(ASSISTANT_HISTORY_MAX_MESSAGES - 2));
  });

  it("renvoie un tableau vide quand aucun message ne vient du joueur", () => {
    const history: AssistantMessage[] = [
      { role: "assistant", content: "réponse 1" },
      { role: "assistant", content: "réponse 2" },
      { role: "assistant", content: "réponse 3" },
    ];
    expect(trimConversation(history)).toEqual([]);
  });

  it("renvoie un tableau vide quand les 10 derniers messages viennent tous de l'assistant", () => {
    // Le seul message du joueur est le premier, retiré par la coupe.
    const history: AssistantMessage[] = [
      { role: "user", content: "question" },
      ...Array.from({ length: ASSISTANT_HISTORY_MAX_MESSAGES }, (_, index): AssistantMessage => ({
        role: "assistant",
        content: `réponse ${String(index + 1)}`,
      })),
    ];
    expect(trimConversation(history)).toEqual([]);
  });

  it("ne modifie pas le tableau reçu", () => {
    const history = conversation(ASSISTANT_HISTORY_MAX_MESSAGES + 1);
    const copy = [...history];
    trimConversation(history);
    expect(history).toEqual(copy);
  });
});

describe("canCallTool", () => {
  it("autorise un appel tant que la limite n'est pas atteinte", () => {
    expect(canCallTool(0)).toBe(true);
    expect(canCallTool(ASSISTANT_MAX_TOOL_CALLS - 1)).toBe(true);
  });

  it("refuse un appel une fois la limite atteinte ou dépassée", () => {
    expect(canCallTool(ASSISTANT_MAX_TOOL_CALLS)).toBe(false);
    expect(canCallTool(ASSISTANT_MAX_TOOL_CALLS + 1)).toBe(false);
  });
});

describe("hasReachedDailyQuestionLimit", () => {
  it("laisse poser des questions à un joueur sous sa limite", () => {
    expect(hasReachedDailyQuestionLimit(0, ASSISTANT_DAILY_QUESTION_LIMIT)).toBe(false);
    expect(
      hasReachedDailyQuestionLimit(
        ASSISTANT_DAILY_QUESTION_LIMIT - 1,
        ASSISTANT_DAILY_QUESTION_LIMIT,
      ),
    ).toBe(false);
  });

  it("bloque un joueur qui a atteint ou dépassé sa limite", () => {
    expect(
      hasReachedDailyQuestionLimit(ASSISTANT_DAILY_QUESTION_LIMIT, ASSISTANT_DAILY_QUESTION_LIMIT),
    ).toBe(true);
    expect(
      hasReachedDailyQuestionLimit(
        ASSISTANT_DAILY_QUESTION_LIMIT + 1,
        ASSISTANT_DAILY_QUESTION_LIMIT,
      ),
    ).toBe(true);
  });

  it("applique la limite plus haute du compte de démo", () => {
    expect(
      hasReachedDailyQuestionLimit(
        ASSISTANT_DEMO_DAILY_QUESTION_LIMIT - 1,
        ASSISTANT_DEMO_DAILY_QUESTION_LIMIT,
      ),
    ).toBe(false);
    expect(
      hasReachedDailyQuestionLimit(
        ASSISTANT_DEMO_DAILY_QUESTION_LIMIT,
        ASSISTANT_DEMO_DAILY_QUESTION_LIMIT,
      ),
    ).toBe(true);
  });

  it("laisse la démo continuer là où un joueur serait bloqué", () => {
    expect(ASSISTANT_DEMO_DAILY_QUESTION_LIMIT).toBeGreaterThan(ASSISTANT_DAILY_QUESTION_LIMIT);
    expect(
      hasReachedDailyQuestionLimit(ASSISTANT_DAILY_QUESTION_LIMIT, ASSISTANT_DAILY_QUESTION_LIMIT),
    ).toBe(true);
    expect(
      hasReachedDailyQuestionLimit(
        ASSISTANT_DAILY_QUESTION_LIMIT,
        ASSISTANT_DEMO_DAILY_QUESTION_LIMIT,
      ),
    ).toBe(false);
  });
});

describe.each([
  ["myLeaguesToolInputSchema", myLeaguesToolInputSchema],
  ["teamsToolInputSchema", teamsToolInputSchema],
])("%s", (_name, schema) => {
  it("accepte un objet vide", () => {
    expect(schema.parse({})).toEqual({});
  });

  it("refuse une clé en trop", () => {
    // Un identifiant glissé par l'IA pour lire les ligues d'un autre joueur.
    expect(schema.safeParse({ userId: LEAGUE_ID }).success).toBe(false);
    expect(schema.safeParse({ teamId: 1 }).success).toBe(false);
  });

  it("refuse ce qui n'est pas un objet", () => {
    expect(schema.safeParse(null).success).toBe(false);
    expect(schema.safeParse(undefined).success).toBe(false);
    expect(schema.safeParse([]).success).toBe(false);
  });
});

describe("standingsToolInputSchema", () => {
  it("accepte un objet vide, pour le classement de toute la ligue", () => {
    expect(standingsToolInputSchema.parse({})).toEqual({});
  });

  it("accepte les deux conférences", () => {
    for (const conference of ["East", "West"] as const) {
      expect(standingsToolInputSchema.parse({ conference })).toEqual({ conference });
    }
  });

  it("refuse une conférence invalide", () => {
    for (const conference of ["Est", "east", "", null, 1]) {
      const result = standingsToolInputSchema.safeParse({ conference });
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.path).toEqual(["conference"]);
    }
  });

  it("refuse une clé en trop, avec ou sans conférence", () => {
    expect(standingsToolInputSchema.safeParse({ teamId: 1 }).success).toBe(false);
    expect(
      standingsToolInputSchema.safeParse({ conference: "East", leagueId: LEAGUE_ID }).success,
    ).toBe(false);
  });

  it("refuse ce qui n'est pas un objet", () => {
    expect(standingsToolInputSchema.safeParse(null).success).toBe(false);
    expect(standingsToolInputSchema.safeParse([]).success).toBe(false);
    expect(standingsToolInputSchema.safeParse("East").success).toBe(false);
  });
});
