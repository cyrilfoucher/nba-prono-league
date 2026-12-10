// Raisons détaillées dans docs/decisions/0012-evaluation-et-serveur-mcp.md.
export const MCP_RATE_LIMIT = { windowMs: 60_000, max: 30 };

// Les messages légitimes sont petits : un `initialize` pèse moins de 2 Ko, un appel d'outil
// quelques centaines d'octets. 16 Ko laisse une large marge, loin des 4 Mo acceptés par le SDK.
export const MCP_MAX_BODY_BYTES = 16 * 1024;
