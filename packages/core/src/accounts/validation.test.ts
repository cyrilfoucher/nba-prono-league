import { describe, expect, it } from "vitest";
import {
  changePasswordSchema,
  signUpSchema,
  type ChangePasswordInput,
  type SignUpInput,
} from "./validation";

const USERNAME_MIN_MESSAGE = "Un minimum de trois caractères est requis";
const USERNAME_MAX_MESSAGE = "Un maximum de 20 caractères est autorisé";
const USERNAME_PATTERN_MESSAGE =
  "Le pseudo ne peut contenir que des lettres sans accent, des chiffres, des tirets et des tirets bas.";
const EMAIL_MESSAGE = "Adresse email invalide";
const PASSWORD_MIN_MESSAGE = "Un minimum de 12 caractères est requis";
const PASSWORD_MAX_MESSAGE = "Le mot de passe ne peut dépasser 128 caractères";
const CURRENT_PASSWORD_REQUIRED_MESSAGE = "La saisie du mot de passe actuel est requise";
const CONFIRMATION_MESSAGE = "La confirmation doit être identique au nouveau mot de passe";

const validInput: SignUpInput = {
  username: "Joueur_1",
  email: "joueur@example.com",
  password: "motdepasse-solide",
};

// Messages d'erreur du champ modifié, dans l'ordre où zod les donne.
function messagesFor(field: keyof SignUpInput, value: string): string[] {
  const result = signUpSchema.safeParse({ ...validInput, [field]: value });
  if (result.success) {
    return [];
  }
  return result.error.issues
    .filter((issue) => issue.path[0] === field)
    .map((issue) => issue.message);
}

describe("signUpSchema", () => {
  it("accepte une inscription valide et renvoie les valeurs inchangées", () => {
    const result = signUpSchema.safeParse(validInput);
    expect(result.success).toBe(true);
    expect(result.data).toEqual(validInput);
  });

  describe("pseudo", () => {
    it("refuse 2 caractères", () => {
      expect(messagesFor("username", "ab")).toEqual([USERNAME_MIN_MESSAGE]);
    });

    it("accepte 3 caractères", () => {
      expect(messagesFor("username", "abc")).toEqual([]);
    });

    it("accepte 20 caractères", () => {
      expect(messagesFor("username", "a".repeat(20))).toEqual([]);
    });

    it("refuse 21 caractères", () => {
      expect(messagesFor("username", "a".repeat(21))).toEqual([USERNAME_MAX_MESSAGE]);
    });

    it("refuse un pseudo vide", () => {
      expect(messagesFor("username", "")).toContain(USERNAME_MIN_MESSAGE);
    });

    it.each(["joueur", "JOUEUR", "Joueur42", "jo-ueur", "jo_ueur", "123", "-_-"])(
      "accepte « %s »",
      (username) => {
        expect(messagesFor("username", username)).toEqual([]);
      },
    );

    it.each([
      ["une lettre accentuée", "Joué"],
      ["un espace au milieu", "jo ueur"],
      ["un espace au début", " joueur"],
      ["un espace à la fin", "joueur "],
      ["un point", "jo.ueur"],
      ["un arobase", "jo@ueur"],
      ["un emoji", "joueur🏀"],
    ])("refuse %s", (_description, username) => {
      expect(messagesFor("username", username)).toEqual([USERNAME_PATTERN_MESSAGE]);
    });
  });

  describe("e-mail", () => {
    it("accepte une adresse valide", () => {
      expect(messagesFor("email", "prenom.nom@example.com")).toEqual([]);
    });

    it.each([
      ["sans arobase", "joueur.example.com"],
      ["sans domaine", "joueur@"],
      ["sans partie locale", "@example.com"],
      ["avec un espace", "jou eur@example.com"],
      ["vide", ""],
    ])("refuse une adresse %s", (_description, email) => {
      expect(messagesFor("email", email)).toEqual([EMAIL_MESSAGE]);
    });

    // Les espaces sont retirés par readSignUpValues (form-data.ts), pas par le schéma :
    // ce test échoue si un .trim() y est remis.
    it("refuse une adresse entourée d'espaces", () => {
      expect(messagesFor("email", " joueur@example.com ")).toEqual([EMAIL_MESSAGE]);
    });
  });

  describe("mot de passe", () => {
    it("refuse 11 caractères", () => {
      expect(messagesFor("password", "a".repeat(11))).toEqual([PASSWORD_MIN_MESSAGE]);
    });

    it("accepte 12 caractères", () => {
      expect(messagesFor("password", "a".repeat(12))).toEqual([]);
    });

    it("accepte 128 caractères", () => {
      expect(messagesFor("password", "a".repeat(128))).toEqual([]);
    });

    it("refuse 129 caractères", () => {
      expect(messagesFor("password", "a".repeat(129))).toEqual([PASSWORD_MAX_MESSAGE]);
    });

    it("compte les espaces autour et les garde tels quels", () => {
      const password = `${"a".repeat(11)} `;
      const result = signUpSchema.safeParse({ ...validInput, password });
      expect(result.success).toBe(true);
      expect(result.data?.password).toBe(password);
    });

    it("n'impose aucune règle de composition", () => {
      expect(messagesFor("password", "abcdefghijkl")).toEqual([]);
    });
  });
});

const validChangePassword: ChangePasswordInput = {
  currentPassword: "ancien-mot-de-passe",
  newPassword: "nouveau-mot-de-passe",
  confirmation: "nouveau-mot-de-passe",
};

// Toutes les erreurs du schéma, avec le champ concerné.
function changePasswordIssues(
  input: Partial<ChangePasswordInput>,
): { field: PropertyKey | undefined; message: string }[] {
  const result = changePasswordSchema.safeParse({ ...validChangePassword, ...input });
  if (result.success) {
    return [];
  }
  return result.error.issues.map((issue) => ({ field: issue.path[0], message: issue.message }));
}

describe("changePasswordSchema", () => {
  it("accepte un changement valide et renvoie les valeurs inchangées", () => {
    const result = changePasswordSchema.safeParse(validChangePassword);
    expect(result.success).toBe(true);
    expect(result.data).toEqual(validChangePassword);
  });

  describe("confirmation", () => {
    it("refuse une confirmation différente, avec une seule erreur sur la confirmation", () => {
      const result = changePasswordSchema.safeParse({
        ...validChangePassword,
        confirmation: "autre-mot-de-passe",
      });
      expect(result.success).toBe(false);
      expect(result.error?.issues).toHaveLength(1);
      expect(result.error?.issues[0]?.path).toEqual(["confirmation"]);
      expect(result.error?.issues[0]?.message).toBe(CONFIRMATION_MESSAGE);
    });

    it("refuse une confirmation vide", () => {
      expect(changePasswordIssues({ confirmation: "" })).toEqual([
        { field: "confirmation", message: CONFIRMATION_MESSAGE },
      ]);
    });

    it("compare les mots de passe tels quels, espaces compris", () => {
      expect(changePasswordIssues({ confirmation: `${validChangePassword.newPassword} ` })).toEqual(
        [{ field: "confirmation", message: CONFIRMATION_MESSAGE }],
      );
    });

    // Zod 4 vérifie la confirmation même si un champ échoue sur une règle (longueur) :
    // les deux erreurs s'affichent ensemble.
    it("signale la confirmation en plus d'un nouveau mot de passe trop court", () => {
      expect(changePasswordIssues({ newPassword: "a".repeat(11), confirmation: "autre" })).toEqual([
        { field: "newPassword", message: PASSWORD_MIN_MESSAGE },
        { field: "confirmation", message: CONFIRMATION_MESSAGE },
      ]);
    });

    // En revanche, si un champ manque (mauvais type), zod 4 n'exécute pas la vérification
    // de la confirmation : elle n'est signalée qu'une fois ce champ fourni.
    it("ne signale pas la confirmation quand un champ manque", () => {
      const result = changePasswordSchema.safeParse({
        newPassword: validChangePassword.newPassword,
        confirmation: "autre-mot-de-passe",
      });
      expect(result.success).toBe(false);
      expect(result.error?.issues.map((issue) => issue.path)).toEqual([["currentPassword"]]);
    });
  });

  describe("nouveau mot de passe", () => {
    it("refuse 11 caractères", () => {
      const newPassword = "a".repeat(11);
      expect(changePasswordIssues({ newPassword, confirmation: newPassword })).toEqual([
        { field: "newPassword", message: PASSWORD_MIN_MESSAGE },
      ]);
    });

    it("accepte 12 caractères", () => {
      const newPassword = "a".repeat(12);
      expect(changePasswordIssues({ newPassword, confirmation: newPassword })).toEqual([]);
    });

    it("accepte 128 caractères", () => {
      const newPassword = "a".repeat(128);
      expect(changePasswordIssues({ newPassword, confirmation: newPassword })).toEqual([]);
    });

    it("refuse 129 caractères", () => {
      const newPassword = "a".repeat(129);
      expect(changePasswordIssues({ newPassword, confirmation: newPassword })).toEqual([
        { field: "newPassword", message: PASSWORD_MAX_MESSAGE },
      ]);
    });
  });

  describe("mot de passe actuel", () => {
    it("refuse un mot de passe actuel vide", () => {
      expect(changePasswordIssues({ currentPassword: "" })).toEqual([
        { field: "currentPassword", message: CURRENT_PASSWORD_REQUIRED_MESSAGE },
      ]);
    });

    // Seule la présence est vérifiée : un ancien mot de passe plus court que les règles
    // actuelles doit rester utilisable pour en changer.
    it("accepte un mot de passe actuel d'un seul caractère", () => {
      expect(changePasswordIssues({ currentPassword: "a" })).toEqual([]);
    });
  });

  it("refuse un champ manquant", () => {
    const result = changePasswordSchema.safeParse({
      currentPassword: validChangePassword.currentPassword,
      newPassword: validChangePassword.newPassword,
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path)).toEqual([["confirmation"]]);
  });
});
