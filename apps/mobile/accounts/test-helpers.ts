import { vi } from "vitest";

// Remplace expo-secure-store (module natif) par un simple dictionnaire en mémoire.
export const secureStore = new Map<string, string>();

export const secureStoreMock = {
  getItemAsync: vi.fn((key: string) => Promise.resolve(secureStore.get(key) ?? null)),
  setItemAsync: vi.fn((key: string, value: string) => {
    secureStore.set(key, value);
    return Promise.resolve();
  }),
  deleteItemAsync: vi.fn((key: string) => {
    secureStore.delete(key);
    return Promise.resolve();
  }),
};

export const API_URL = "http://192.168.1.20:3000";
export const DEVICE_ID = "0b6f1f0e-5a7c-4c1e-9a53-2d3f4e5a6b7c";
export const SERVER_DEVICE_ID = "7d1e2f3a-4b5c-4d6e-8f70-81a2b3c4d5e6";

export const fetchMock = vi.fn<typeof fetch>();

export function jsonResponse(body: unknown, status = 200): Response {
  return Response.json(body, { status });
}

// En-têtes et options du n-ième appel à fetch.
export function fetchCall(index = 0): { url: string; init: RequestInit; headers: Headers } {
  const call = fetchMock.mock.calls[index];
  if (!call) {
    throw new Error(`Pas d'appel à fetch n°${index}`);
  }
  const [input, init = {}] = call;
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  return { url, init, headers: new Headers(init.headers) };
}
