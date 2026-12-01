import { MAX_LEAGUE_MEMBERS } from "@repo/core";
import { describe, expect, it } from "vitest";

import { getJoinLeagueErrorMessage } from "./error-messages";

describe("getJoinLeagueErrorMessage", () => {
  it("signale une adhésion déjà faite", () => {
    expect(getJoinLeagueErrorMessage("already-member")).toBe("Déjà membre de cette ligue.");
  });

  it("signale une ligue complète avec la limite de @repo/core", () => {
    expect(getJoinLeagueErrorMessage("league-full")).toBe(
      `Cette ligue est complète (${String(MAX_LEAGUE_MEMBERS)} membres maximum).`,
    );
  });

  it("signale un code d'invitation inconnu", () => {
    expect(getJoinLeagueErrorMessage("league-not-found")).toBe(
      "Aucune ligue ne correspond à ce code d'invitation.",
    );
  });
});
