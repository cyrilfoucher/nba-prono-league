import { describe, expect, it } from "vitest";

import { readText } from "./form-data";

function formDataOf(entries: Record<string, string>): FormData {
  const formData = new FormData();
  for (const [name, value] of Object.entries(entries)) {
    formData.set(name, value);
  }
  return formData;
}

describe("readText", () => {
  it("renvoie le texte du champ", () => {
    expect(readText(formDataOf({ username: "Joueur_1" }), "username")).toBe("Joueur_1");
  });

  it("renvoie une chaîne vide pour un champ absent", () => {
    expect(readText(new FormData(), "username")).toBe("");
  });

  it("renvoie une chaîne vide quand un fichier remplace le texte", () => {
    const formData = new FormData();
    formData.set("username", new File(["contenu"], "pseudo.txt"));
    expect(readText(formData, "username")).toBe("");
  });
});
