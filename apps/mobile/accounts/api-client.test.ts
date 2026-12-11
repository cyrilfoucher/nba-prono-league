import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { apiFetch, MissingApiUrlError } from "./api-client";
import { onSessionExpired } from "./session-expired";
import {
  API_URL,
  DEVICE_ID,
  fetchCall,
  fetchMock,
  jsonResponse,
  secureStore,
  secureStoreMock,
} from "./test-helpers";

vi.mock("expo-secure-store", async () => (await import("./test-helpers")).secureStoreMock);

beforeEach(() => {
  secureStore.clear();
  vi.stubEnv("EXPO_PUBLIC_API_URL", API_URL);
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("apiFetch", () => {
  it("envoie le jeton, l'id d'appareil et le JSON, sans cookie", async () => {
    secureStore.set("session_token", "signed.token");
    secureStore.set("device_id", DEVICE_ID);
    fetchMock.mockResolvedValue(jsonResponse({ ok: true }));

    await apiFetch("/api/predictions", { method: "POST", body: { gameId: 1 } });

    const { url, init, headers } = fetchCall();
    expect(url).toBe(`${API_URL}/api/predictions`);
    expect(init.method).toBe("POST");
    expect(init.credentials).toBe("omit");
    expect(init.body).toBe(JSON.stringify({ gameId: 1 }));
    expect(headers.get("authorization")).toBe("Bearer signed.token");
    expect(headers.get("x-device-id")).toBe(DEVICE_ID);
    expect(headers.get("content-type")).toBe("application/json");
  });

  it("n'ajoute ni jeton, ni id, ni Content-Type quand rien n'est rangé et sans corps", async () => {
    fetchMock.mockResolvedValue(jsonResponse({}));

    await apiFetch("/api/games?jour=2026-12-11");

    const { init, headers } = fetchCall();
    expect(init.method).toBe("GET");
    expect(init.credentials).toBe("omit");
    expect(init.body).toBeUndefined();
    expect(headers.has("authorization")).toBe(false);
    expect(headers.has("x-device-id")).toBe(false);
    expect(headers.has("content-type")).toBe(false);
  });

  it("n'envoie pas le jeton quand withSession vaut false", async () => {
    secureStore.set("session_token", "signed.token");
    fetchMock.mockResolvedValue(jsonResponse({}));

    await apiFetch("/api/mobile/sign-in", { method: "POST", body: {}, withSession: false });

    expect(fetchCall().headers.has("authorization")).toBe(false);
  });

  it("retire la barre finale de l'adresse du serveur", async () => {
    vi.stubEnv("EXPO_PUBLIC_API_URL", `${API_URL}/`);
    fetchMock.mockResolvedValue(jsonResponse({}));

    await apiFetch("/api/games");

    expect(fetchCall().url).toBe(`${API_URL}/api/games`);
  });

  it("efface le jeton rangé puis prévient l'appli quand le serveur répond 401", async () => {
    secureStore.set("session_token", "expired.token");
    secureStore.set("device_id", DEVICE_ID);
    fetchMock.mockResolvedValue(jsonResponse({ error: "Session expirée." }, 401));
    const tokenWhenNotified: (string | undefined)[] = [];
    const unsubscribe = onSessionExpired(() => {
      tokenWhenNotified.push(secureStore.get("session_token"));
    });

    const response = await apiFetch("/api/predictions", { method: "POST", body: {} });
    unsubscribe();

    expect(response.status).toBe(401);
    expect(secureStore.has("session_token")).toBe(false);
    expect(secureStore.get("device_id")).toBe(DEVICE_ID);
    expect(tokenWhenNotified).toEqual([undefined]);
  });

  it("prévient l'appli même si l'effacement du jeton échoue", async () => {
    secureStore.set("session_token", "expired.token");
    fetchMock.mockResolvedValue(jsonResponse({ error: "Session expirée." }, 401));
    secureStoreMock.deleteItemAsync.mockRejectedValueOnce(new Error("Keychain indisponible"));
    const listener = vi.fn();
    const unsubscribe = onSessionExpired(listener);

    await expect(apiFetch("/api/games")).rejects.toThrow("Keychain indisponible");
    unsubscribe();

    expect(listener).toHaveBeenCalledOnce();
  });

  it("ne prévient pas l'appli d'un 401 sans jeton envoyé", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ error: "Identifiants incorrects." }, 401));
    const listener = vi.fn();
    const unsubscribe = onSessionExpired(listener);

    await apiFetch("/api/mobile/sign-in", { method: "POST", body: {}, withSession: false });
    unsubscribe();

    expect(listener).not.toHaveBeenCalled();
    expect(secureStoreMock.deleteItemAsync).not.toHaveBeenCalled();
  });

  it("garde le jeton pour une autre erreur, sans prévenir l'appli", async () => {
    secureStore.set("session_token", "signed.token");
    fetchMock.mockResolvedValue(jsonResponse({ error: "Pronostic verrouillé." }, 409));
    const listener = vi.fn();
    const unsubscribe = onSessionExpired(listener);

    await apiFetch("/api/predictions", { method: "POST", body: {} });
    unsubscribe();

    expect(secureStore.get("session_token")).toBe("signed.token");
    expect(listener).not.toHaveBeenCalled();
  });

  it("refuse de partir sans EXPO_PUBLIC_API_URL", async () => {
    vi.stubEnv("EXPO_PUBLIC_API_URL", "");

    await expect(apiFetch("/api/games")).rejects.toBeInstanceOf(MissingApiUrlError);
    await expect(apiFetch("/api/games")).rejects.toThrow("EXPO_PUBLIC_API_URL est absente");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("laisse passer une erreur réseau", async () => {
    fetchMock.mockRejectedValue(new TypeError("Network request failed"));

    await expect(apiFetch("/api/games")).rejects.toThrow("Network request failed");
    expect(secureStoreMock.deleteItemAsync).not.toHaveBeenCalled();
  });
});
