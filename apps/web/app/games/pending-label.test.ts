import type { GameStatus } from "@repo/core";
import { describe, expect, it } from "vitest";

import { getPendingLabel } from "./pending-label";

describe("getPendingLabel", () => {
  it.each<[GameStatus, string]>([
    ["postponed", "Non joué"],
    ["canceled", "Non joué"],
    ["scheduled", "À venir"],
    ["in_progress", "En cours"],
  ])("écrit « %s » en « %s »", (status, label) => {
    expect(getPendingLabel(status)).toBe(label);
  });
});
