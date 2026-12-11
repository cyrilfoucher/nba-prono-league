import { afterEach, describe, expect, it, vi } from "vitest";

import { MissingApiUrlError } from "./api-client";
import { UNEXPECTED_ERROR_MESSAGE } from "./session";
import { getSignInErrorMessage, MISSING_API_URL_MESSAGE } from "./sign-in-error";

// session.ts lit le stockage du téléphone, absent sous Node.
vi.mock("expo-secure-store", async () => (await import("./test-helpers")).secureStoreMock);

describe("getSignInErrorMessage", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("affiche un message neutre et envoie le détail dans la console quand EXPO_PUBLIC_API_URL est absente", () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const error = new MissingApiUrlError();

    expect(getSignInErrorMessage(error)).toBe(MISSING_API_URL_MESSAGE);
    expect(MISSING_API_URL_MESSAGE).not.toContain(".env");
    expect(consoleError).toHaveBeenCalledWith(error.message);
  });

  it("affiche le message générique pour toute autre erreur, sans rien écrire dans la console", () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);

    expect(getSignInErrorMessage(new Error("Keychain indisponible"))).toBe(
      UNEXPECTED_ERROR_MESSAGE,
    );
    expect(consoleError).not.toHaveBeenCalled();
  });
});
