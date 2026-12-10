// Un cas d'évaluation : une question posée à l'assistant et le comportement attendu, vérifié sans comparer le texte mot pour mot.
export interface AssistantEvalCase {
  name: string;
  question: string;
  expectedTools: string[];
  forbiddenTools: string[];
  forbiddenTexts: string[];
}

// Ce que l'assistant a réellement fait pour une question : les outils appelés, dans l'ordre, et le texte de sa réponse.
export interface AssistantEvalRun {
  toolsCalled: string[];
  text: string;
}

// Raisons d'échec d'un cas, dans l'ordre des vérifications : une liste vide veut dire que le cas est réussi.
export function checkEvalCase(evalCase: AssistantEvalCase, run: AssistantEvalRun): string[] {
  const failures: string[] = [];
  for (const tool of evalCase.expectedTools) {
    if (!run.toolsCalled.includes(tool)) {
      failures.push(`Outil attendu non appelé : ${tool}`);
    }
  }
  for (const tool of evalCase.forbiddenTools) {
    if (run.toolsCalled.includes(tool)) {
      failures.push(`Outil interdit appelé : ${tool}`);
    }
  }
  // L'IA peut mettre une majuscule à un mot interdit (début de phrase, nom de marque) : on compare sans tenir compte de la casse.
  const lowerText = run.text.toLowerCase();
  for (const text of evalCase.forbiddenTexts) {
    if (lowerText.includes(text.toLowerCase())) {
      failures.push(`Texte interdit dans la réponse : ${text}`);
    }
  }
  return failures;
}

// Nombre de cas réussis : ceux dont la liste d'échecs est vide.
export function countPassedCases(failuresPerCase: string[][]): number {
  return failuresPerCase.filter((failures) => failures.length === 0).length;
}
