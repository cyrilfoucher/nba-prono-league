import { describe, expect, it } from "vitest";

import {
  DEMO_ACCOUNT,
  DEMO_PLAYERS,
  isDemoAccount,
  isDemoEmail,
  isDemoLeagueCreator,
  isDemoSignInIdentifier,
  isDemoUsername,
} from "./accounts";

describe("isDemoAccount", () => {
  it("reconnaît le pseudo du compte de démo tel que rangé dans la session", () => {
    expect(isDemoAccount("demo")).toBe(true);
  });

  it.each([
    ["le nom affiché, avec une majuscule", "Demo"],
    ["en majuscules", "DEMO"],
    ["un joueur fictif", "moussa_23"],
    ["un préfixe", "dem"],
    ["un suffixe", "demo_fan"],
    ["un préfixe ajouté", "xdemo"],
    ["un espace autour", " demo "],
    ["l'e-mail du compte de démo", "demo@demo.invalid"],
    ["une chaîne vide", ""],
  ])("refuse %s", (_description, username) => {
    expect(isDemoAccount(username)).toBe(false);
  });

  it("refuse null et undefined", () => {
    expect(isDemoAccount(null)).toBe(false);
    expect(isDemoAccount(undefined)).toBe(false);
  });
});

describe("isDemoUsername", () => {
  it.each([DEMO_ACCOUNT, ...DEMO_PLAYERS].map((user) => user.username))(
    "reconnaît le pseudo réservé %s",
    (username) => {
      expect(isDemoUsername(username)).toBe(true);
    },
  );

  it.each(["demo", "DEMO", "moussa_23", "MOUSSA_23", "Tom_FADEAWAY"])(
    "ignore la casse : %s est réservé",
    (username) => {
      expect(isDemoUsername(username)).toBe(true);
    },
  );

  it.each([
    ["un préfixe", "Moussa_2"],
    ["un suffixe", "Moussa_234"],
    ["un préfixe ajouté", "XDemo"],
    ["un espace avant", " Demo"],
    ["un espace après", "Demo "],
    ["un e-mail de démo", "demo@demo.invalid"],
    ["un nom proche", "Moussa23"],
    ["une chaîne vide", ""],
  ])("refuse %s", (_description, username) => {
    expect(isDemoUsername(username)).toBe(false);
  });
});

describe("isDemoLeagueCreator", () => {
  it.each(["demo", "moussa_23", "tom_fadeaway"])(
    "reconnaît une ligue créée par le compte de démo %s",
    (creatorUsername) => {
      expect(isDemoLeagueCreator(creatorUsername)).toBe(true);
    },
  );

  it.each([
    ["un créateur supprimé", null],
    ["un vrai compte au pseudo proche", "demo_fan"],
    ["un vrai compte au pseudo prolongé", "moussa_234"],
    ["un vrai compte ordinaire", "cyril"],
  ])("refuse %s", (_description, creatorUsername) => {
    expect(isDemoLeagueCreator(creatorUsername)).toBe(false);
  });
});

describe("isDemoEmail", () => {
  it.each([DEMO_ACCOUNT, ...DEMO_PLAYERS].map((user) => user.email))(
    "reconnaît l'e-mail réservé %s",
    (email) => {
      expect(isDemoEmail(email)).toBe(true);
    },
  );

  it("ignore la casse", () => {
    expect(isDemoEmail("Demo@Demo.INVALID")).toBe(true);
    expect(isDemoEmail("CLARA_HOOPS@demo.invalid")).toBe(true);
  });

  it.each([
    ["un autre domaine", "demo@demo.com"],
    ["un autre nom sur le domaine de démo", "cyril@demo.invalid"],
    ["un suffixe au domaine", "demo@demo.invalid.fr"],
    ["un préfixe au nom", "xdemo@demo.invalid"],
    ["un espace autour", " demo@demo.invalid "],
    ["le pseudo seul", "demo"],
    ["une chaîne vide", ""],
  ])("refuse %s", (_description, email) => {
    expect(isDemoEmail(email)).toBe(false);
  });
});

describe("isDemoSignInIdentifier", () => {
  it("reconnaît le pseudo et l'e-mail du compte de démo, en minuscules", () => {
    expect(isDemoSignInIdentifier("demo")).toBe(true);
    expect(isDemoSignInIdentifier("demo@demo.invalid")).toBe(true);
  });

  it.each([
    // La saisie arrive déjà en minuscules et sans espaces : la fonction ne les retire pas.
    ["le pseudo avec une majuscule", "Demo"],
    ["l'e-mail en majuscules", "DEMO@DEMO.INVALID"],
    ["un espace autour", " demo "],
    ["un joueur fictif", "moussa_23"],
    ["l'e-mail d'un joueur fictif", "moussa_23@demo.invalid"],
    ["un suffixe", "demo_fan"],
    ["un préfixe", "dem"],
    ["un autre domaine", "demo@demo.com"],
    ["une chaîne vide", ""],
  ])("refuse %s", (_description, identifier) => {
    expect(isDemoSignInIdentifier(identifier)).toBe(false);
  });
});

describe("taux de réussite des pronos générés", () => {
  it("donne 58 % au compte de démo", () => {
    expect(DEMO_ACCOUNT.accuracy).toBe(58);
  });

  it("donne à chaque compte un taux différent, entre 45 et 70 %", () => {
    const accuracies = [DEMO_ACCOUNT, ...DEMO_PLAYERS].map((user) => user.accuracy);
    expect(new Set(accuracies).size).toBe(accuracies.length);
    for (const accuracy of accuracies) {
      expect(accuracy).toBeGreaterThanOrEqual(45);
      expect(accuracy).toBeLessThanOrEqual(70);
    }
  });
});
