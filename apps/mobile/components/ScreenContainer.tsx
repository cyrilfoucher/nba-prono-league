import type { ReactNode } from "react";
import { ScrollView, StyleSheet } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { space, useColors } from "../theme";

type ScreenContainerProps = {
  children: ReactNode;
};

// L'en-tête et la barre d'onglets gèrent déjà le haut et le bas ; restent les côtés, en paysage.
export function ScreenContainer({ children }: ScreenContainerProps) {
  const colors = useColors();

  return (
    <SafeAreaView
      edges={["left", "right"]}
      style={[styles.safeArea, { backgroundColor: colors.background }]}
    >
      <ScrollView contentContainerStyle={styles.content}>{children}</ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  content: {
    gap: space[4],
    paddingHorizontal: space[4],
    paddingTop: space[6],
    paddingBottom: space[8],
  },
});
