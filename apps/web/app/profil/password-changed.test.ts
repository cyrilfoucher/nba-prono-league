import { describe, expect, it } from "vitest";

import { isPasswordChanged } from "./password-changed";

describe("isPasswordChanged", () => {
  it("reconnaît la valeur « modifie »", () => {
    expect(isPasswordChanged("modifie")).toBe(true);
  });

  it.each([
    ["absente", undefined],
    ["vide", ""],
    ["autre", "modifié"],
    ["en majuscules", "MODIFIE"],
    ["répétée (tableau)", ["modifie", "modifie"]],
  ])("ignore une valeur %s", (_label, value) => {
    expect(isPasswordChanged(value)).toBe(false);
  });
});
