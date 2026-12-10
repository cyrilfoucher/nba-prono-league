import { EmptyState } from "../../components/EmptyState";
import { ScreenContainer } from "../../components/ScreenContainer";

export default function LeaguesScreen() {
  return (
    <ScreenContainer>
      <EmptyState
        title="Mes ligues"
        description="Les ligues privées, leurs classements et l'adhésion par code d'invitation arriveront bientôt dans l'appli."
      />
    </ScreenContainer>
  );
}
