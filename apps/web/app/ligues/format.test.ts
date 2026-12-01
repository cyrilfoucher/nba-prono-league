import { describe, expect, it } from "vitest";

import { formatMemberCount } from "./format";

describe("formatMemberCount", () => {
  it.each([
    [0, "0 membre"],
    [1, "1 membre"],
    [2, "2 membres"],
    [50, "50 membres"],
  ])("écrit %i en « %s »", (count, label) => {
    expect(formatMemberCount(count)).toBe(label);
  });
});
