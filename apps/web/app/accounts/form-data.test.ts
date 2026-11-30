import { describe, expect, it } from "vitest";

import { getSignUpFieldErrors, hasErrors, readSignUpValues } from "./form-data";

function formDataOf(entries: Record<string, string>): FormData {
  const formData = new FormData();
  for (const [name, value] of Object.entries(entries)) {
    formData.set(name, value);
  }
  return formData;
}

const validValues = {
  username: "Joueur_1",
  email: "joueur@example.com",
  password: "motdepasse-solide",
};

describe("readSignUpValues", () => {
  it("retire les espaces et tabulations autour du pseudo et de l'e-mail", () => {
    const values = readSignUpValues(
      formDataOf({
        username: "  Joueur_1\t",
        email: "\t joueur@example.com  ",
        password: "motdepasse-solide",
      }),
    );
    expect(values.username).toBe("Joueur_1");
    expect(values.email).toBe("joueur@example.com");
  });

  it("garde le mot de passe tel quel, espaces compris", () => {
    const password = "  mot de passe  ";
    const values = readSignUpValues(formDataOf({ ...validValues, password }));
    expect(values.password).toBe(password);
  });

  it("renvoie des chaînes vides pour un formulaire vide", () => {
    expect(readSignUpValues(new FormData())).toEqual({ username: "", email: "", password: "" });
  });
});

describe("getSignUpFieldErrors", () => {
  it("renvoie un objet vide quand tout est valide", () => {
    expect(getSignUpFieldErrors(validValues)).toEqual({});
  });

  it("ne garde que le premier message d'un champ", () => {
    // Un pseudo vide déclenche deux règles : longueur minimale puis caractères autorisés.
    expect(getSignUpFieldErrors({ ...validValues, username: "" })).toEqual({
      username: "Un minimum de trois caractères est requis",
    });
  });

  it("signale les trois champs à la fois", () => {
    expect(getSignUpFieldErrors({ username: "ab", email: "joueur", password: "court" })).toEqual({
      username: "Un minimum de trois caractères est requis",
      email: "Adresse email invalide",
      password: "Un minimum de 12 caractères est requis",
    });
  });
});

describe("hasErrors", () => {
  it("renvoie faux sans erreur", () => {
    expect(hasErrors({})).toBe(false);
  });

  it("renvoie vrai avec au moins une erreur", () => {
    expect(hasErrors({ email: "Adresse email invalide" })).toBe(true);
  });
});
