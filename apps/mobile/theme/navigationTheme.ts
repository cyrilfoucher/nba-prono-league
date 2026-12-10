import { DarkTheme, DefaultTheme, type Theme } from "expo-router";

import type { ColorPalette } from "./colors";

// Fond des écrans pendant les transitions : sans lui, un éclair blanc apparaît en mode sombre.
export function getNavigationTheme(colors: ColorPalette): Theme {
  const base = colors.isDark ? DarkTheme : DefaultTheme;
  return {
    ...base,
    colors: {
      ...base.colors,
      primary: colors.accentText,
      background: colors.background,
      card: colors.surface,
      text: colors.text,
      border: colors.border,
      notification: colors.accent,
    },
  };
}
