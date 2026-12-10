// Source de hasard sûre du serveur, passée aux règles de core : core ne dépend pas de crypto, absent du mobile.
export function randomBytes(length: number): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(length));
}
