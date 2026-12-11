import { describe, expect, it } from "vitest";

import { isJsonRequest, jsonBodyErrorResponse, readJsonBody } from "./json-body";

function request(body: string, contentType: string | null): Request {
  return new Request("http://localhost/api/test", {
    method: "POST",
    headers: contentType === null ? {} : { "content-type": contentType },
    body,
  });
}

describe("isJsonRequest", () => {
  it.each(["application/json", "application/json; charset=utf-8", "Application/JSON"])(
    "accepte %j",
    (contentType) => {
      expect(isJsonRequest(request("{}", contentType))).toBe(true);
    },
  );

  it.each([
    "text/plain",
    "application/x-www-form-urlencoded",
    "multipart/form-data",
    "application/jsonp",
  ])("refuse %j, qu'un formulaire d'un autre site peut envoyer sans accord", (contentType) => {
    expect(isJsonRequest(request("{}", contentType))).toBe(false);
  });
});

describe("readJsonBody", () => {
  it("analyse un corps JSON sous la limite", async () => {
    expect(await readJsonBody(request('{"a":1}', "application/json"), 100)).toEqual({
      ok: true,
      body: { a: 1 },
    });
  });

  it("refuse un corps sans le type JSON avant de le lire", async () => {
    expect(await readJsonBody(request("{}", "text/plain"), 100)).toEqual({
      ok: false,
      error: "not-json",
    });
  });

  it("refuse un corps trop gros", async () => {
    expect(await readJsonBody(request(`"${"a".repeat(200)}"`, "application/json"), 100)).toEqual({
      ok: false,
      error: "too-large",
    });
  });

  it("refuse un JSON illisible ou un corps vide", async () => {
    for (const body of ["{pas du json", ""]) {
      expect(await readJsonBody(request(body, "application/json"), 100)).toEqual({
        ok: false,
        error: "invalid-json",
      });
    }
  });
});

describe("jsonBodyErrorResponse", () => {
  it.each([
    ["not-json", 415],
    ["too-large", 413],
    ["unreadable", 400],
    ["invalid-json", 400],
  ] as const)("répond %s avec le statut %i", async (error, status) => {
    const response = jsonBodyErrorResponse(error);

    const body: unknown = await response.json();

    expect(response.status).toBe(status);
    expect(body).toHaveProperty("error");
  });
});
