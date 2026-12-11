import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MissingApiUrlError } from "./api-client";
import {
  hasSessionToken,
  NETWORK_ERROR_MESSAGE,
  signIn,
  signInDemo,
  signOut,
  UNEXPECTED_ERROR_MESSAGE,
} from "./session";
import {
  API_URL,
  DEVICE_ID,
  fetchCall,
  fetchMock,
  jsonResponse,
  SERVER_DEVICE_ID,
  secureStore,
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

describe("signIn", () => {
  it("range le jeton et l'id d'appareil après une connexion réussie", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ token: "signed.token", deviceId: SERVER_DEVICE_ID }),
    );

    const result = await signIn("cyril@example.com", "secret-password");

    expect(result).toEqual({ ok: true });
    expect(secureStore.get("session_token")).toBe("signed.token");
    expect(secureStore.get("device_id")).toBe(SERVER_DEVICE_ID);
    const { url, init, headers } = fetchCall();
    expect(url).toBe(`${API_URL}/api/mobile/sign-in`);
    expect(init.method).toBe("POST");
    expect(init.credentials).toBe("omit");
    expect(init.body).toBe(
      JSON.stringify({ identifier: "cyril@example.com", password: "secret-password" }),
    );
    expect(headers.get("content-type")).toBe("application/json");
  });

  it("envoie l'id d'appareil déjà rangé, mais pas un ancien jeton", async () => {
    secureStore.set("device_id", DEVICE_ID);
    secureStore.set("session_token", "old.token");
    fetchMock.mockResolvedValue(jsonResponse({ token: "new.token", deviceId: DEVICE_ID }));

    await signIn("cyril", "secret-password");

    const { headers } = fetchCall();
    expect(headers.get("x-device-id")).toBe(DEVICE_ID);
    expect(headers.has("authorization")).toBe(false);
    expect(secureStore.get("session_token")).toBe("new.token");
  });

  it("renvoie le message du serveur et range l'id d'appareil pour des identifiants faux", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(
        { error: "Identifiant ou mot de passe incorrect.", deviceId: SERVER_DEVICE_ID },
        401,
      ),
    );

    const result = await signIn("cyril", "wrong-password");

    expect(result).toEqual({
      ok: false,
      error: "Identifiant ou mot de passe incorrect.",
      status: 401,
    });
    expect(secureStore.get("device_id")).toBe(SERVER_DEVICE_ID);
    expect(secureStore.has("session_token")).toBe(false);
  });

  it("renvoie le message du serveur quand la limite de tentatives est atteinte", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ error: "Trop de tentatives.", deviceId: SERVER_DEVICE_ID }, 429),
    );

    const result = await signIn("cyril", "secret-password");

    expect(result).toEqual({ ok: false, error: "Trop de tentatives.", status: 429 });
    expect(secureStore.get("device_id")).toBe(SERVER_DEVICE_ID);
    expect(secureStore.has("session_token")).toBe(false);
  });

  it("renvoie un message neutre quand le serveur est injoignable", async () => {
    fetchMock.mockRejectedValue(new TypeError("Network request failed"));

    const result = await signIn("cyril", "secret-password");

    expect(result).toEqual({ ok: false, error: NETWORK_ERROR_MESSAGE, status: null });
    expect(secureStore.size).toBe(0);
  });

  it("renvoie un message neutre quand la réponse n'est pas du JSON", async () => {
    fetchMock.mockResolvedValue(new Response("<html>Bad Gateway</html>", { status: 502 }));

    const result = await signIn("cyril", "secret-password");

    expect(result).toEqual({ ok: false, error: UNEXPECTED_ERROR_MESSAGE, status: 502 });
  });

  it("refuse un succès sans jeton", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ deviceId: SERVER_DEVICE_ID }));

    const result = await signIn("cyril", "secret-password");

    expect(result).toEqual({ ok: false, error: UNEXPECTED_ERROR_MESSAGE, status: 200 });
    expect(secureStore.has("session_token")).toBe(false);
  });

  it("signale l'absence de EXPO_PUBLIC_API_URL au lieu d'une erreur réseau", async () => {
    vi.stubEnv("EXPO_PUBLIC_API_URL", "");

    await expect(signIn("cyril", "secret-password")).rejects.toBeInstanceOf(MissingApiUrlError);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("signInDemo", () => {
  it("se connecte au compte de démo avec un corps vide", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ token: "demo.token", deviceId: SERVER_DEVICE_ID }));

    const result = await signInDemo();

    expect(result).toEqual({ ok: true });
    expect(secureStore.get("session_token")).toBe("demo.token");
    expect(secureStore.get("device_id")).toBe(SERVER_DEVICE_ID);
    const { url, init, headers } = fetchCall();
    expect(url).toBe(`${API_URL}/api/mobile/demo`);
    expect(init.body).toBe("{}");
    expect(headers.get("content-type")).toBe("application/json");
  });

  it("renvoie le message du serveur quand la démo est indisponible", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ error: "La démo est indisponible.", deviceId: SERVER_DEVICE_ID }, 503),
    );

    const result = await signInDemo();

    expect(result).toEqual({ ok: false, error: "La démo est indisponible.", status: 503 });
    expect(secureStore.get("device_id")).toBe(SERVER_DEVICE_ID);
  });
});

describe("signOut", () => {
  it("prévient le serveur avec le jeton, puis l'efface en gardant l'id d'appareil", async () => {
    secureStore.set("session_token", "signed.token");
    secureStore.set("device_id", DEVICE_ID);
    fetchMock.mockResolvedValue(jsonResponse({ success: true }));

    await signOut();

    const { url, init, headers } = fetchCall();
    expect(url).toBe(`${API_URL}/api/auth/sign-out`);
    expect(init.method).toBe("POST");
    expect(init.credentials).toBe("omit");
    expect(headers.get("authorization")).toBe("Bearer signed.token");
    expect(secureStore.has("session_token")).toBe(false);
    expect(secureStore.get("device_id")).toBe(DEVICE_ID);
  });

  it("efface le jeton même quand le serveur est injoignable", async () => {
    secureStore.set("session_token", "signed.token");
    fetchMock.mockRejectedValue(new TypeError("Network request failed"));

    await expect(signOut()).resolves.toBeUndefined();
    expect(secureStore.has("session_token")).toBe(false);
  });

  it("efface le jeton même quand le serveur répond une erreur", async () => {
    secureStore.set("session_token", "signed.token");
    fetchMock.mockResolvedValue(jsonResponse({ error: "Erreur" }, 500));

    await signOut();

    expect(secureStore.has("session_token")).toBe(false);
  });

  it("n'appelle pas le serveur sans jeton rangé", async () => {
    await signOut();

    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("hasSessionToken", () => {
  it("dit si un jeton est rangé", async () => {
    expect(await hasSessionToken()).toBe(false);
    secureStore.set("session_token", "signed.token");
    expect(await hasSessionToken()).toBe(true);
  });
});
