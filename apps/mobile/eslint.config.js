import { reactNativeConfig } from "@repo/eslint-config/react-native";

/** @type {import("eslint").Linter.Config[]} */
export default [
  ...reactNativeConfig,
  {
    languageOptions: {
      parserOptions: {
        // Dossier à partir duquel typescript-eslint cherche le tsconfig de l'appli.
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
];
