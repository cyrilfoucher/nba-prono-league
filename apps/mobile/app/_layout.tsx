import { SplashScreen, Stack, ThemeProvider } from "expo-router";
import { useEffect } from "react";
import { StatusBar, StyleSheet, View } from "react-native";

import { SessionProvider, useSession } from "../accounts/SessionProvider";
import { getNavigationTheme, useColors } from "../theme";

// L'écran de lancement reste affiché tant que la présence d'un jeton n'est pas connue.
SplashScreen.preventAutoHideAsync().catch(() => {
  // Écran de lancement indisponible : le fond neutre de RootNavigator prend le relais.
});

export default function RootLayout() {
  const colors = useColors();

  return (
    <ThemeProvider value={getNavigationTheme(colors)}>
      {/* Texte clair en haut : l'en-tête est sombre dans les deux modes. */}
      <StatusBar barStyle="light-content" />
      <SessionProvider>
        <RootNavigator />
      </SessionProvider>
    </ThemeProvider>
  );
}

function RootNavigator() {
  const colors = useColors();
  const { status } = useSession();
  const isLoading = status === "loading";
  const isSignedIn = status === "signedIn";

  useEffect(() => {
    if (!isLoading) {
      SplashScreen.hide();
    }
  }, [isLoading]);

  // Aucun écran tant que le stockage n'est pas lu : ni la connexion ni les onglets ne clignotent.
  if (isLoading) {
    return <View style={[styles.loading, { backgroundColor: colors.background }]} />;
  }

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={isSignedIn}>
        <Stack.Screen name="(tabs)" />
      </Stack.Protected>
      <Stack.Protected guard={!isSignedIn}>
        <Stack.Screen name="connexion" />
      </Stack.Protected>
    </Stack>
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
  },
});
