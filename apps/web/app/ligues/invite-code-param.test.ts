import { normalizeInviteCode } from "@repo/core";
import { describe, expect, it } from "vitest";

import { decodeInviteCodeParam } from "./invite-code-param";

describe("decodeInviteCodeParam", () => {
  it("décode un espace encodé", () => {
    expect(decodeInviteCodeParam("3n9%2067p")).toBe("3n9 67p");
  });

  it("laisse inchangé un code déjà propre", () => {
    expect(decodeInviteCodeParam("3N967P")).toBe("3N967P");
  });

  it("renvoie null pour un encodage invalide", () => {
    expect(decodeInviteCodeParam("%E0")).toBeNull();
  });

  it("donne, une fois normalisé, le code attendu par la base", () => {
    const decoded = decodeInviteCodeParam("3n9%2067p");

    expect(decoded === null ? null : normalizeInviteCode(decoded)).toBe("3N967P");
  });
});
