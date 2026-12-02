import { changePasswordSchema } from "@repo/core";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  getChangePasswordFieldErrors,
  getSignUpFieldErrors,
  hasErrors,
  readChangePasswordValues,
  readSignUpValues,
} from "./form-data";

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

const validChangePasswordValues = {
  currentPassword: "ancien-motdepasse",
  newPassword: "nouveau-motdepasse-solide",
  confirmation: "nouveau-motdepasse-solide",
};

describe("readChangePasswordValues", () => {
  it("lit les trois champs du formulaire", () => {
    expect(readChangePasswordValues(formDataOf(validChangePasswordValues))).toEqual(
      validChangePasswordValues,
    );
  });

  it("garde les trois mots de passe tels quels, espaces compris", () => {
    const values = {
      currentPassword: "  ancien mot de passe ",
      newPassword: "\tnouveau mot de passe  ",
      confirmation: "\tnouveau mot de passe  ",
    };
    expect(readChangePasswordValues(formDataOf(values))).toEqual(values);
  });

  it("renvoie une chaîne vide pour un champ absent", () => {
    expect(readChangePasswordValues(formDataOf({ newPassword: "nouveau-motdepasse" }))).toEqual({
      currentPassword: "",
      newPassword: "nouveau-motdepasse",
      confirmation: "",
    });
  });

  it("renvoie une chaîne vide quand un fichier remplace un champ", () => {
    const formData = formDataOf(validChangePasswordValues);
    formData.set("currentPassword", new Blob(["ancien-motdepasse"]));
    expect(readChangePasswordValues(formData).currentPassword).toBe("");
  });
});

describe("getChangePasswordFieldErrors", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renvoie un objet vide quand tout est valide", () => {
    expect(getChangePasswordFieldErrors(validChangePasswordValues)).toEqual({});
  });

  it("signale un mot de passe actuel vide", () => {
    expect(
      getChangePasswordFieldErrors({ ...validChangePasswordValues, currentPassword: "" }),
    ).toEqual({ currentPassword: "La saisie du mot de passe actuel est requise" });
  });

  it("accepte un mot de passe actuel d'un seul caractère", () => {
    expect(
      getChangePasswordFieldErrors({ ...validChangePasswordValues, currentPassword: "a" }),
    ).toEqual({});
  });

  it("signale une confirmation différente sur le champ confirmation", () => {
    expect(
      getChangePasswordFieldErrors({
        ...validChangePasswordValues,
        confirmation: "nouveau-motdepasse-solidE",
      }),
    ).toEqual({ confirmation: "La confirmation doit être identique au nouveau mot de passe" });
  });

  it("refuse une confirmation qui ne diffère que par des espaces", () => {
    expect(
      getChangePasswordFieldErrors({
        ...validChangePasswordValues,
        confirmation: "nouveau-motdepasse-solide ",
      }),
    ).toEqual({ confirmation: "La confirmation doit être identique au nouveau mot de passe" });
  });

  it.each([
    [11, "Un minimum de 12 caractères est requis"],
    [129, "Le mot de passe ne peut dépasser 128 caractères"],
  ])("refuse un nouveau mot de passe de %i caractères", (length, message) => {
    const newPassword = "x".repeat(length);
    expect(
      getChangePasswordFieldErrors({
        ...validChangePasswordValues,
        newPassword,
        confirmation: newPassword,
      }),
    ).toEqual({ newPassword: message });
  });

  it.each([12, 128])("accepte un nouveau mot de passe de %i caractères, à la limite", (length) => {
    const newPassword = "x".repeat(length);
    expect(
      getChangePasswordFieldErrors({
        ...validChangePasswordValues,
        newPassword,
        confirmation: newPassword,
      }),
    ).toEqual({});
  });

  it("signale les trois champs à la fois", () => {
    expect(
      getChangePasswordFieldErrors({
        currentPassword: "",
        newPassword: "court",
        confirmation: "autre",
      }),
    ).toEqual({
      currentPassword: "La saisie du mot de passe actuel est requise",
      newPassword: "Un minimum de 12 caractères est requis",
      confirmation: "La confirmation doit être identique au nouveau mot de passe",
    });
  });

  it("ne garde que le premier message d'un champ", () => {
    // Aucune saisie ne déclenche deux règles sur un même champ de changePasswordSchema :
    // on ajoute un second message au champ confirmation dans le résultat du vrai schéma.
    const realSafeParse = changePasswordSchema.safeParse.bind(changePasswordSchema);
    vi.spyOn(changePasswordSchema, "safeParse").mockImplementationOnce((data) => {
      const result = realSafeParse(data);
      const firstIssue = result.error?.issues[0];
      if (firstIssue) {
        result.error?.issues.push({ ...firstIssue, message: "Second message" });
      }
      return result;
    });

    expect(
      getChangePasswordFieldErrors({ ...validChangePasswordValues, confirmation: "autre" }),
    ).toEqual({ confirmation: "La confirmation doit être identique au nouveau mot de passe" });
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
