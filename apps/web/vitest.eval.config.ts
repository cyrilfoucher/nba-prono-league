import { existsSync } from "node:fs";
import process from "node:process";
import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

// Comme next.config.js : DATABASE_URL et ANTHROPIC_API_KEY sont dans le .env à la racine du monorepo.
const rootEnvFile = fileURLToPath(new URL("../../.env", import.meta.url));
if (existsSync(rootEnvFile)) {
  process.loadEnvFile(rootEnvFile);
}

// Lancée seulement par `pnpm eval`, jamais par `pnpm test` ni par la CI (docs/decisions/0012).
export default defineConfig({
  test: {
    environment: "node",
    include: ["**/*.eval.ts"],
    exclude: ["**/node_modules/**", "**/.next/**"],
  },
});
