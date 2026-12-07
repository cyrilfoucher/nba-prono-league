import { redirect } from "next/navigation";

import { decodeUrlParam } from "../../url-param";

interface OldInvitationPageProps {
  params: Promise<{ code: string }>;
}

// Anciens liens d'invitation, sans pseudo du créateur : ils mènent au formulaire, code
// prérempli. Aucun essai n'est compté et aucune ligue n'est cherchée ici.
export default async function OldInvitationPage({ params }: OldInvitationPageProps) {
  const code = decodeUrlParam((await params).code);
  redirect(
    code === null ? "/ligues/rejoindre" : `/ligues/rejoindre?code=${encodeURIComponent(code)}`,
  );
}
