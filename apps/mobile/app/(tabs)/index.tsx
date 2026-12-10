import { EmptyState } from "../../components/EmptyState";
import { ScreenContainer } from "../../components/ScreenContainer";
import { TodayLabel } from "../../games/TodayLabel";

export default function GamesScreen() {
  return (
    <ScreenContainer>
      <TodayLabel />
      <EmptyState
        title="Matchs du jour"
        description="Les matchs de la nuit et la saisie des pronostics arriveront bientôt dans l'appli."
      />
    </ScreenContainer>
  );
}
