import type { Metadata } from "next";
import localFont from "next/font/local";
import { cookies } from "next/headers";
import { unstable_rethrow } from "next/navigation";

import { getCurrentUser, toDisplayUser, type CurrentUser } from "./accounts/session";
import { AppShell } from "./components/AppShell";
import "./globals.css";
import { parseTheme, THEME_COOKIE_NAME, themeAttribute } from "./theme/theme";

const geistSans = localFont({
  src: "./fonts/GeistVF.woff",
  variable: "--font-geist-sans",
});

export const metadata: Metadata = {
  title: "PronoLeague",
  description:
    "Pronostics des matchs NBA de la nuit entre amis : des points à gagner et des ligues privées pour se comparer.",
};

// Une panne de la base ne doit pas casser tout le site : on affiche le menu visiteur.
async function getCurrentUserOrNull(): Promise<CurrentUser | null> {
  try {
    return await getCurrentUser();
  } catch (error) {
    // headers() peut lever une erreur interne de Next, qu'il doit recevoir.
    unstable_rethrow(error);
    console.error("Lecture de la session impossible :", error);
    return null;
  }
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Lire le cookie ici pose data-theme dès le HTML envoyé : aucun éclair de couleur.
  const cookieStore = await cookies();
  const theme = parseTheme(cookieStore.get(THEME_COOKIE_NAME)?.value);
  const user = await getCurrentUserOrNull();

  return (
    <html lang="fr" className={geistSans.variable} data-theme={themeAttribute(theme)}>
      <body>
        <AppShell initialTheme={theme} user={user === null ? null : toDisplayUser(user)}>
          {children}
        </AppShell>
      </body>
    </html>
  );
}
