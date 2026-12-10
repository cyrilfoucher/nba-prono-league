import { Stack, ThemeProvider } from "expo-router";
import { StatusBar } from "react-native";

import { getNavigationTheme, useColors } from "../theme";

export default function RootLayout() {
  const colors = useColors();

  return (
    <ThemeProvider value={getNavigationTheme(colors)}>
      {/* Texte clair en haut : l'en-tête est sombre dans les deux modes. */}
      <StatusBar barStyle="light-content" />
      <Stack screenOptions={{ headerShown: false }} />
    </ThemeProvider>
  );
}
