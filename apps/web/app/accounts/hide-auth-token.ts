// En-tête où le plugin bearer met le jeton signé de session (ADR 0014).
export const AUTH_TOKEN_HEADER = "set-auth-token";
const EXPOSE_HEADERS = "access-control-expose-headers";

// Le site garde son cookie HttpOnly : le jeton, lisible par JavaScript, ne doit pas atteindre le
// navigateur. Les routes mobiles le lisent côté serveur avec `returnHeaders`, sans passer par ici.
export function hideAuthToken(response: Response): Response {
  const exposed = (response.headers.get(EXPOSE_HEADERS) ?? "")
    .split(",")
    .map((header) => header.trim())
    .filter((header) => header !== "");
  const otherExposed = exposed.filter((header) => header.toLowerCase() !== AUTH_TOKEN_HEADER);
  if (!response.headers.has(AUTH_TOKEN_HEADER) && otherExposed.length === exposed.length) {
    return response;
  }

  const headers = new Headers(response.headers);
  headers.delete(AUTH_TOKEN_HEADER);
  if (otherExposed.length > 0) {
    headers.set(EXPOSE_HEADERS, otherExposed.join(", "));
  } else {
    headers.delete(EXPOSE_HEADERS);
  }
  // Les en-têtes d'une réponse peuvent être en lecture seule : une copie est renvoyée.
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
