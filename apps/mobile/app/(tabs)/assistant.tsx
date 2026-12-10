import { EmptyState } from "../../components/EmptyState";
import { ScreenContainer } from "../../components/ScreenContainer";

export default function AssistantScreen() {
  return (
    <ScreenContainer>
      <EmptyState
        title="Assistant IA"
        description="Les questions sur les matchs, les équipes et les classements arriveront bientôt dans l'appli."
      />
    </ScreenContainer>
  );
}
