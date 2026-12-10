import { getIP } from "better-auth/api";

// Ajoutés par Vercel : absents en local avec `pnpm dev`.
export const IP_ADDRESS_HEADERS = ["x-vercel-forwarded-for", "x-forwarded-for"];

// Même lecture que le limiteur de connexion (ADR 0007). getIP se rabat sur 127.0.0.1 en
// développement et en test : sans en-tête d'IP, on renvoie null pour que l'appelant décide.
export function readClientIp(headers: Headers): string | null {
  if (!IP_ADDRESS_HEADERS.some((header) => headers.has(header))) {
    return null;
  }
  return getIP(headers, { advanced: { ipAddress: { ipAddressHeaders: IP_ADDRESS_HEADERS } } });
}
