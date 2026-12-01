export const INVITE_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const INVITE_CODE_LENGTH = 6;

export function generateInviteCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(INVITE_CODE_LENGTH));
  let code = "";
  for (const byte of bytes) {
    code += INVITE_CODE_ALPHABET.charAt(byte % INVITE_CODE_ALPHABET.length);
  }
  return code;
}

export function normalizeInviteCode(input: string): string {
  return input.replaceAll(" ", "").toUpperCase();
}
