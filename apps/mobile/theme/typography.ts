import type { TextStyle } from "react-native";

// Tailles du site converties en points (1rem = 16).
export const fontSize = {
  xs: 12,
  sm: 14,
  md: 16,
  lg: 20,
  xl: 24,
} as const;

export const fontWeight = {
  bold: "700",
} as const satisfies Record<string, TextStyle["fontWeight"]>;
