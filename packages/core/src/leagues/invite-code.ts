export const INVITE_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const INVITE_CODE_LENGTH = 6;
// Un octet va de 0 à 255 : à partir de ce seuil, le modulo favoriserait les premiers caractères.
const UNBIASED_BYTE_LIMIT = 256 - (256 % INVITE_CODE_ALPHABET.length);

// Le hasard est fourni par l'appelant : core ne dépend pas de crypto, absent du mobile, et les tests peuvent imposer les octets.
export function generateInviteCode(getRandomBytes: (length: number) => Uint8Array): string {
  let code = "";
  while (code.length < INVITE_CODE_LENGTH) {
    const bytes = getRandomBytes(INVITE_CODE_LENGTH);
    for (const byte of bytes) {
      if (byte < UNBIASED_BYTE_LIMIT && code.length < INVITE_CODE_LENGTH) {
        code += INVITE_CODE_ALPHABET.charAt(byte % INVITE_CODE_ALPHABET.length);
      }
    }
  }
  return code;
}

export function normalizeInviteCode(input: string): string {
  return input.replaceAll(" ", "").toUpperCase();
}
