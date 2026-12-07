export const INVITE_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const INVITE_CODE_LENGTH = 6;
// Un octet va de 0 à 255 : au-delà de ce seuil, le modulo favoriserait les premiers caractères
const MAX_UNBIASED_BYTE = 256 - (256 % INVITE_CODE_ALPHABET.length);

export function generateInviteCode(): string {
  let code = "";
  while (code.length < INVITE_CODE_LENGTH) {
    const bytes = crypto.getRandomValues(new Uint8Array(INVITE_CODE_LENGTH));
    for (const byte of bytes) {
      if (byte < MAX_UNBIASED_BYTE && code.length < INVITE_CODE_LENGTH) {
        code += INVITE_CODE_ALPHABET.charAt(byte % INVITE_CODE_ALPHABET.length);
      }
    }
  }
  return code;
}

export function normalizeInviteCode(input: string): string {
  return input.replaceAll(" ", "").toUpperCase();
}
