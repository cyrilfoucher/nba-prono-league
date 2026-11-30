import { describe, expect, it } from "vitest";

import { getSafeRedirectPath, withNextPath } from "./redirect";

describe("getSafeRedirectPath", () => {
  it.each(["/", "/ligues", "/ligues/rejoindre/ABC234", "/classement?vue=ligue"])(
    "accepte le chemin interne %s",
    (path) => {
      expect(getSafeRedirectPath(path)).toBe(path);
    },
  );

  it.each([
    ["une adresse complète", "https://exemple.com"],
    ["une adresse sans protocole", "//exemple.com"],
    ["une barre oblique inversée", "/\\exemple.com"],
    ["un chemin relatif", "ligues"],
    ["une chaîne vide", ""],
    ["un protocole javascript", "javascript:alert(1)"],
    ["une tabulation cachée", "/\t/exemple.com"],
    ["un retour à la ligne caché", "/\n/exemple.com"],
  ])("renvoie « / » pour %s", (_description, value) => {
    expect(getSafeRedirectPath(value)).toBe("/");
  });

  it("renvoie « / » sans valeur", () => {
    expect(getSafeRedirectPath(undefined)).toBe("/");
    expect(getSafeRedirectPath(null)).toBe("/");
  });

  it("renvoie « / » quand le paramètre est répété dans l'URL", () => {
    expect(getSafeRedirectPath(["/ligues", "/classement"])).toBe("/");
  });
});

describe("withNextPath", () => {
  it("ajoute le chemin encodé en paramètre", () => {
    expect(withNextPath("/connexion", "/ligues/rejoindre/ABC234")).toBe(
      "/connexion?suivant=%2Fligues%2Frejoindre%2FABC234",
    );
  });

  it("n'ajoute rien pour l'accueil", () => {
    expect(withNextPath("/connexion", "/")).toBe("/connexion");
  });

  it("n'ajoute rien pour un chemin dangereux", () => {
    expect(withNextPath("/inscription", "//exemple.com")).toBe("/inscription");
  });
});
