import { describe, expect, it } from "vitest";

import { getTeamResult } from "./team-result";

describe("getTeamResult", () => {
  it("marque l'équipe gagnante", () => {
    expect(getTeamResult("home", "home")).toBe("winner");
    expect(getTeamResult("visitor", "visitor")).toBe("winner");
  });

  it("marque l'équipe perdante", () => {
    expect(getTeamResult("home", "visitor")).toBe("loser");
    expect(getTeamResult("visitor", "home")).toBe("loser");
  });

  it("ne marque aucune équipe sans vainqueur", () => {
    expect(getTeamResult("home", null)).toBe("none");
    expect(getTeamResult("visitor", null)).toBe("none");
  });
});
