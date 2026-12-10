import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { PrismaClient } from "@repo/db";

import { createPublicToolbox } from "../../assistant/tools";

// Un serveur par requête : en mode sans état, le SDK refuse de réutiliser un transport.
export function createMcpServer(db: PrismaClient): McpServer {
  const server = new McpServer({ name: "nba-prono", version: "1.0.0" });
  const toolbox = createPublicToolbox(db);
  for (const tool of toolbox.tools) {
    // Le SDK valide les paramètres avec le schéma Zod de core avant d'appeler le handler.
    server.registerTool(
      tool.name,
      { description: tool.description, inputSchema: tool.schema },
      async (input) => {
        // execute ne lève jamais : une erreur devient un résultat d'outil en erreur.
        const { content, isError } = await toolbox.execute(tool.name, input);
        return { content: [{ type: "text", text: content }], isError };
      },
    );
  }
  return server;
}
