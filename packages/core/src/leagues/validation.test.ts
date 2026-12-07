import { describe, expect, it } from "vitest";
import { INVITE_CODE_LENGTH, normalizeInviteCode } from "./invite-code";
import { joinLeagueSchema } from "./validation";

const VALID_CODE = "ABC234";

describe("joinLeagueSchema", () => {
  describe("creatorUsername", () => {
    it("met le pseudo en minuscules et retire les espaces au début et à la fin", () => {
      const result = joinLeagueSchema.safeParse({
        creatorUsername: "  Moussa_23 ",
        code: VALID_CODE,
      });

      expect(result.success).toBe(true);
      expect(result.data?.creatorUsername).toBe("moussa_23");
    });

    it("refuse un pseudo vide", () => {
      const result = joinLeagueSchema.safeParse({ creatorUsername: "", code: VALID_CODE });

      expect(result.success).toBe(false);
      expect(result.error?.issues).toHaveLength(1);
      expect(result.error?.issues[0]?.path).toEqual(["creatorUsername"]);
      expect(result.error?.issues[0]?.message).toBe("Le pseudo du créateur est requis");
    });

    it("refuse un pseudo fait uniquement d'espaces", () => {
      const result = joinLeagueSchema.safeParse({ creatorUsername: "   ", code: VALID_CODE });

      expect(result.success).toBe(false);
      expect(result.error?.issues).toHaveLength(1);
      expect(result.error?.issues[0]?.path).toEqual(["creatorUsername"]);
      expect(result.error?.issues[0]?.message).toBe("Le pseudo du créateur est requis");
    });

    it("refuse un pseudo de 21 caractères", () => {
      const result = joinLeagueSchema.safeParse({
        creatorUsername: "a".repeat(21),
        code: VALID_CODE,
      });

      expect(result.success).toBe(false);
      expect(result.error?.issues).toHaveLength(1);
      expect(result.error?.issues[0]?.path).toEqual(["creatorUsername"]);
      expect(result.error?.issues[0]?.message).toBe("Un maximum de 20 caractères est autorisé");
    });

    it("accepte un pseudo de 20 caractères", () => {
      const result = joinLeagueSchema.safeParse({
        creatorUsername: "a".repeat(20),
        code: VALID_CODE,
      });

      expect(result.success).toBe(true);
      expect(result.data?.creatorUsername).toBe("a".repeat(20));
    });

    it("mesure la longueur après avoir retiré les espaces", () => {
      // 20 caractères utiles, mais 24 caractères bruts avec les espaces.
      const result = joinLeagueSchema.safeParse({
        creatorUsername: `  ${"A".repeat(20)}  `,
        code: VALID_CODE,
      });

      expect(result.success).toBe(true);
      expect(result.data?.creatorUsername).toBe("a".repeat(20));
    });
  });

  describe("code", () => {
    it("normalise le code comme normalizeInviteCode", () => {
      const input = " abc 234 ";

      const result = joinLeagueSchema.safeParse({ creatorUsername: "moussa_23", code: input });

      expect(result.success).toBe(true);
      expect(result.data?.code).toBe("ABC234");
      expect(result.data?.code).toBe(normalizeInviteCode(input));
    });

    it("vérifie la longueur après avoir retiré les espaces", () => {
      // 6 caractères utiles, mais 9 caractères bruts avec les espaces.
      const result = joinLeagueSchema.safeParse({
        creatorUsername: "moussa_23",
        code: "AB C2 34 ",
      });

      expect(result.success).toBe(true);
      expect(result.data?.code).toBe("ABC234");
    });

    it.each([
      ["trop court", "ABC23"],
      ["trop long", "ABC2345"],
      ["vide", ""],
      ["fait uniquement d'espaces", "      "],
    ])("refuse un code %s sur le champ code", (_label, code) => {
      const result = joinLeagueSchema.safeParse({ creatorUsername: "moussa_23", code });

      expect(result.success).toBe(false);
      expect(result.error?.issues).toHaveLength(1);
      expect(result.error?.issues[0]?.path).toEqual(["code"]);
      expect(result.error?.issues[0]?.message).toBe(
        `Le code fait ${INVITE_CODE_LENGTH} caractères`,
      );
    });
  });
});
