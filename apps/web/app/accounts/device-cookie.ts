import { cookies } from "next/headers";

import { DEVICE_COOKIE } from "./rate-limit";

const ONE_YEAR_IN_SECONDS = 365 * 24 * 60 * 60;

// Identifie l'appareil pour la limite des tentatives (voir rate-limit.ts).
// Hors d'un fichier "use server", où toute fonction exportée devient une action
// appelable depuis le navigateur.
export async function ensureDeviceCookie(): Promise<void> {
  const cookieStore = await cookies();
  if (cookieStore.has(DEVICE_COOKIE)) {
    return;
  }
  cookieStore.set(DEVICE_COOKIE, crypto.randomUUID(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: ONE_YEAR_IN_SECONDS,
  });
}
