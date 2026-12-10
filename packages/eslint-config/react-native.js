import { globalIgnores } from "eslint/config";
import pluginReactHooks from "eslint-plugin-react-hooks";
import { config as baseConfig } from "./base.js";

/**
 * Configuration ESLint pour l'appli mobile Expo.
 *
 * @type {import("eslint").Linter.Config[]}
 * */
export const reactNativeConfig = [
  ...baseConfig,
  globalIgnores([".expo/**", "expo-env.d.ts", "ios/**", "android/**"]),
  pluginReactHooks.configs.flat.recommended,
];
