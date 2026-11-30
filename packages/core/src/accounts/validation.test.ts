import { describe, expect, it } from "vitest";
import { signUpSchema, type SignUpInput } from "./validation";

const USERNAME_MIN_MESSAGE = "Un minimum de trois caractères est requis";
const USERNAME_MAX_MESSAGE = "Un maximum de 20 caractères est autorisé";
const USERNAME_PATTERN_MESSAGE =
  "Le pseudo ne peut contenir que des lettres sans accent, des chiffres, des tirets et des tirets bas.";
const EMAIL_MESSAGE = "Adresse email invalide";
const PASSWORD_MIN_MESSAGE = "Un minimum de 12 caractères est requis";
const PASSWORD_MAX_MESSAGE = "Le mot de passe ne peut dépasser 128 caractères";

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
