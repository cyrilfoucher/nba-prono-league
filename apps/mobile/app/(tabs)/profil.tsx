import { SignOutButton } from "../../accounts/SignOutButton";
import { EmptyState } from "../../components/EmptyState";
import { ScreenContainer } from "../../components/ScreenContainer";

export default function ProfileScreen() {
  return (
    <ScreenContainer>
      <EmptyState
        title="Mon profil"
        description="L'historique des pronostics et les statistiques personnelles arriveront bientôt dans l'appli."
      />
      <SignOutButton />
    </ScreenContainer>
  );
}
