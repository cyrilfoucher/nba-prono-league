import { describe, expect, it } from "vitest";

import { hideAuthToken } from "./hide-auth-token";

function responseWith(headers: [string, string][], status = 200): Response {
  return new Response(JSON.stringify({ ok: true }), { status, headers });
}

describe("hideAuthToken", () => {
  it("retire le jeton et l'en-tête qui l'expose, garde le reste", async () => {
    const response = hideAuthToken(
      responseWith([
        ["set-auth-token", "jeton.signature"],
        ["access-control-expose-headers", "set-auth-token"],
        ["set-cookie", "better-auth.session_token=jeton.signature; Path=/; HttpOnly"],
        ["set-cookie", "better-auth.session_data=donnees; Path=/; HttpOnly"],
        ["content-type", "application/json"],
      ]),
    );

    expect(response.headers.has("set-auth-token")).toBe(false);
    expect(response.headers.has("access-control-expose-headers")).toBe(false);
    expect(response.headers.getSetCookie()).toEqual([
      "better-auth.session_token=jeton.signature; Path=/; HttpOnly",
      "better-auth.session_data=donnees; Path=/; HttpOnly",
    ]);
    expect(response.headers.get("content-type")).toBe("application/json");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
  });

  it("ne retire que set-auth-token des en-têtes exposés", () => {
    const response = hideAuthToken(
      responseWith([
        ["set-auth-token", "jeton.signature"],
        ["access-control-expose-headers", "X-Request-Id, Set-Auth-Token,Content-Length"],
      ]),
    );

    expect(response.headers.get("access-control-expose-headers")).toBe(
      "X-Request-Id, Content-Length",
    );
  });

  it("garde le statut d'une redirection et son adresse", () => {
    const response = hideAuthToken(
      new Response(null, {
        status: 302,
        headers: { location: "/ligues", "set-auth-token": "jeton.signature" },
      }),
    );

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("/ligues");
    expect(response.headers.has("set-auth-token")).toBe(false);
  });

  it("renvoie la même réponse quand le jeton n'y est pas", () => {
    const original = responseWith([["access-control-expose-headers", "X-Request-Id"]]);

    expect(hideAuthToken(original)).toBe(original);
  });
});
