import { describe, expect, it } from "vitest";

import { getInvitationPath } from "./invitation-path";

describe("getInvitationPath", () => {
  it("place le pseudo du créateur puis le code dans l'adresse", () => {
    expect(getInvitationPath("moussa_23", "ABC234")).toBe("/ligues/invitation/moussa_23/ABC234");
  });

  it("encode les caractères spéciaux des deux segments", () => {
    expect(getInvitationPath("a/b c", "3n9 67p")).toBe("/ligues/invitation/a%2Fb%20c/3n9%2067p");
  });
});
