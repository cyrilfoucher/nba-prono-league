// Adresse de la page de confirmation d'une invitation : c'est aussi le lien à partager.
export function getInvitationPath(creatorUsername: string, code: string): string {
  return `/ligues/invitation/${encodeURIComponent(creatorUsername)}/${encodeURIComponent(code)}`;
}
