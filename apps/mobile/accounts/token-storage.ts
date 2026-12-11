import * as SecureStore from "expo-secure-store";

// Stockage chiffré du téléphone (Keychain sur iOS, Keystore sur Android), jamais AsyncStorage.
const SESSION_TOKEN_KEY = "session_token";
const DEVICE_ID_KEY = "device_id";

export function readSessionToken(): Promise<string | null> {
  return SecureStore.getItemAsync(SESSION_TOKEN_KEY);
}

export function saveSessionToken(token: string): Promise<void> {
  return SecureStore.setItemAsync(SESSION_TOKEN_KEY, token);
}

export function clearSessionToken(): Promise<void> {
  return SecureStore.deleteItemAsync(SESSION_TOKEN_KEY);
}

export function readDeviceId(): Promise<string | null> {
  return SecureStore.getItemAsync(DEVICE_ID_KEY);
}

export function saveDeviceId(deviceId: string): Promise<void> {
  return SecureStore.setItemAsync(DEVICE_ID_KEY, deviceId);
}
