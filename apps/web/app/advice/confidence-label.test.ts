import { describe, expect, it } from "vitest";

import { CONFIDENCE_LABELS } from "./confidence-label";

describe("CONFIDENCE_LABELS", () => {
  it("traduit les trois niveaux de confiance en français", () => {
    expect(CONFIDENCE_LABELS.low).toBe("faible");
    expect(CONFIDENCE_LABELS.medium).toBe("moyenne");
    expect(CONFIDENCE_LABELS.high).toBe("forte");
  });
});
