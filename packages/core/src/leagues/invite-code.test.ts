import { describe, expect, it, vi } from "vitest";
import {
  generateInviteCode,
  INVITE_CODE_ALPHABET,
  INVITE_CODE_LENGTH,
  normalizeInviteCode,
} from "./invite-code";

// Source de hasard imposée par le test : chaque appel reçoit le tirage suivant de la file.
function queueRandomBytes(draws: number[][]) {
  const queue = [...draws];
  return vi.fn((length: number) => {
    const draw = queue.shift();
    if (draw === undefined) {
      throw new Error("Plus aucun tirage prévu dans le test");
    }
    expect(draw).toHaveLength(length);
    return Uint8Array.from(draw);
  });
}

function realRandomBytes(length: number): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(length));
}

function charAt(index: number): string {
  return INVITE_CODE_ALPHABET.charAt(index);
}

describe("generateInviteCode", () => {
  it("génère toujours 6 caractères pris dans l'alphabet", () => {
    for (let i = 0; i < 200; i++) {
      const code = generateInviteCode(realRandomBytes);
      expect(code).toHaveLength(INVITE_CODE_LENGTH);
      for (const char of code) {
        expect(INVITE_CODE_ALPHABET).toContain(char);
      }
    }
  });

  it("ignore les octets de 248 à 255 et refait un tirage pour compléter le code", () => {
    const getRandomBytes = queueRandomBytes([
      [0, 248, 32, 255, 64, 250],
      [96, 4, 5, 6, 7, 8],
    ]);

    const code = generateInviteCode(getRandomBytes);

    expect(getRandomBytes).toHaveBeenCalledTimes(2);
    expect(getRandomBytes).toHaveBeenCalledWith(INVITE_CODE_LENGTH);
    // 32 % 31 = 1, 64 % 31 = 2, 96 % 31 = 3
    expect(code).toBe(charAt(0) + charAt(1) + charAt(2) + charAt(3) + charAt(4) + charAt(5));
    expect(code).toBe("ABCDEF");
  });

  it("utilise l'octet 247, le dernier accepté", () => {
    const getRandomBytes = queueRandomBytes([[247, 247, 247, 247, 247, 247]]);

    const code = generateInviteCode(getRandomBytes);

    expect(getRandomBytes).toHaveBeenCalledTimes(1);
    expect(code).toBe("999999");
  });

  it("ne dépasse jamais 6 caractères après un second tirage", () => {
    const getRandomBytes = queueRandomBytes([
      [0, 1, 2, 3, 4, 249],
      [5, 6, 7, 8, 9, 10],
    ]);

    const code = generateInviteCode(getRandomBytes);

    expect(getRandomBytes).toHaveBeenCalledTimes(2);
    expect(getRandomBytes).toHaveBeenCalledWith(INVITE_CODE_LENGTH);
    expect(code).toHaveLength(INVITE_CODE_LENGTH);
    expect(code).toBe("ABCDEF");
  });
});

describe("normalizeInviteCode", () => {
  it("retire les espaces au début, au milieu et à la fin", () => {
    expect(normalizeInviteCode("  ABC DEF  ")).toBe("ABCDEF");
  });

  it("met le code en majuscules", () => {
    expect(normalizeInviteCode("abc2de")).toBe("ABC2DE");
  });
});
