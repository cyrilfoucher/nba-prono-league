import { describe, expect, it, vi } from "vitest";

import { notifySessionExpired, onSessionExpired } from "./session-expired";

describe("onSessionExpired", () => {
  it("prévient chaque abonné", () => {
    const first = vi.fn();
    const second = vi.fn();
    const unsubscribeFirst = onSessionExpired(first);
    const unsubscribeSecond = onSessionExpired(second);

    notifySessionExpired();

    expect(first).toHaveBeenCalledOnce();
    expect(second).toHaveBeenCalledOnce();
    unsubscribeFirst();
    unsubscribeSecond();
  });

  it("ne prévient plus un abonné désabonné", () => {
    const listener = vi.fn();
    const unsubscribe = onSessionExpired(listener);

    unsubscribe();
    notifySessionExpired();

    expect(listener).not.toHaveBeenCalled();
  });

  it("prévient les autres abonnés quand l'un se désabonne pendant l'appel", () => {
    const other = vi.fn();
    const unsubscribeSelf = onSessionExpired(() => {
      unsubscribeSelf();
    });
    const unsubscribeOther = onSessionExpired(other);

    notifySessionExpired();
    notifySessionExpired();

    expect(other).toHaveBeenCalledTimes(2);
    unsubscribeOther();
  });
});
