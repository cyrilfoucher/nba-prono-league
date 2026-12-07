import { normalizeInviteCode } from "@repo/core";
import { describe, expect, it } from "vitest";

import { decodeUrlParam } from "./url-param";

describe("decodeUrlParam", () => {
  it("décode un espace encodé", () => {
    expect(decodeUrlParam("3n9%2067p")).toBe("3n9 67p");
  });

  it("laisse inchangé un code déjà propre", () => {
    expect(decodeUrlParam("3N967P")).toBe("3N967P");
  });

  it("renvoie null pour un encodage invalide", () => {
    expect(decodeUrlParam("%E0")).toBeNull();
  });

  it("donne, une fois normalisé, le code attendu par la base", () => {
    const decoded = decodeUrlParam("3n9%2067p");

    expect(decoded === null ? null : normalizeInviteCode(decoded)).toBe("3N967P");
  });
});
