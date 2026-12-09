import { describe, expect, it, vi } from "vitest";

import { countAssistantQuestion } from "./assistant-usage";
import type { PrismaClient } from "./generated/prisma/client";

const USER_ID = "user-1";
const TODAY = "2026-12-09";

function createFakeDb(rows: { count: number }[]) {
  const queryRaw = vi.fn<
    (strings: TemplateStringsArray, ...values: unknown[]) => Promise<{ count: number }[]>
  >(() => Promise.resolve(rows));
  // countAssistantQuestion n'utilise que $queryRaw : le reste de PrismaClient est inutile ici.
  const db = { $queryRaw: queryRaw } as unknown as PrismaClient;
  return { db, queryRaw };
}

describe("countAssistantQuestion", () => {
  it("renvoie le total du jour, question en cours comprise", async () => {
    const { db } = createFakeDb([{ count: 3 }]);

    await expect(countAssistantQuestion(db, USER_ID, TODAY)).resolves.toBe(3);
  });

  it("passe le joueur et le jour en paramètres, jamais dans le texte SQL", async () => {
    const { db, queryRaw } = createFakeDb([{ count: 1 }]);

    await countAssistantQuestion(db, USER_ID, TODAY);

    const [strings, ...values] = queryRaw.mock.calls[0] ?? [];
    expect(values).toEqual([USER_ID, TODAY]);
    expect(strings?.join("")).not.toContain(USER_ID);
    expect(strings?.join("")).toContain("ON CONFLICT");
  });

  it("lève une erreur si la base ne renvoie aucune ligne", async () => {
    const { db } = createFakeDb([]);

    await expect(countAssistantQuestion(db, USER_ID, TODAY)).rejects.toThrow();
  });
});
