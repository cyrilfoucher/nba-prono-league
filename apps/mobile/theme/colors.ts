// Valeurs reprises des variables CSS du site (apps/web/app/globals.css).
export type ColorPalette = {
  isDark: boolean;
  background: string;
  surface: string;
  text: string;
  textMuted: string;
  border: string;
  accent: string;
  accentText: string;
  onAccent: string;
  error: string;
};

export const lightColors: ColorPalette = {
  isDark: false,
  background: "#f3f4f6",
  surface: "#ffffff",
  text: "#15171c",
  textMuted: "#596070",
  border: "#d9dce3",
  accent: "#f97316",
  accentText: "#c2410c",
  onAccent: "#1a0c00",
  error: "#b91c1c",
};

export const darkColors: ColorPalette = {
  isDark: true,
  background: "#0b0c0f",
  surface: "#16181d",
  text: "#eef0f3",
  textMuted: "#a3a9b6",
  border: "#2c3038",
  accent: "#f97316",
  accentText: "#fb923c",
  onAccent: "#1a0c00",
  error: "#f87171",
};

// Comme sur le site, l'en-tête reste sombre dans les deux modes.
export const headerColors = {
  background: "#0a0a0c",
  text: "#ffffff",
} as const;
