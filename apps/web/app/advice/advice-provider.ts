// Seul point de contact avec le fournisseur d'IA : le reste du code ne connaît que cette interface.
export interface AdviceProvider {
  readonly model: string;
  // Texte brut de la réponse, ou null si l'IA a refusé de répondre ou a été coupée.
  requestAdvice(prompt: string): Promise<string | null>;
}
