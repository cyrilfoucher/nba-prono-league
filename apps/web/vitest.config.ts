import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  oxc: {
    jsx: { runtime: "automatic" },
  },
  test: {
    environment: "node",
    // L'évaluation de l'assistant appelle la vraie IA : elle ne tourne qu'avec `pnpm eval`.
    exclude: [...configDefaults.exclude, "**/*.eval.ts"],
  },
});
