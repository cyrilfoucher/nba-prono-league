import { useColorScheme } from "react-native";

import { darkColors, lightColors, type ColorPalette } from "./colors";

// Suit le mode clair ou sombre du téléphone, comme la position « Système » du site.
export function useColors(): ColorPalette {
  return useColorScheme() === "dark" ? darkColors : lightColors;
}
