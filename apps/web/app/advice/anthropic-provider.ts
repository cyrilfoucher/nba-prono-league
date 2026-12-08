import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { gameAdviceSchema } from "@repo/core";

import type { AdviceProvider } from "./advice-provider";

export const ADVICE_MODEL = "claude-haiku-5-5";

// La réflexion du modèle compte dans cette limite : on laisse de la marge au-delà du JSON.
const MAX_TOKENS = 2000;

// Pire cas d'un match : 2 essais de generateAdvice × 2 requêtes (1 nouvelle tentative du SDK)
// × 10 s, soit environ 40 s, sous la limite de 60 s de la route. Par défaut, le SDK attendrait
// 10 minutes par requête.
const REQUEST_TIMEOUT_MS = 10_000;
const SDK_MAX_RETRIES = 1;

export const ADVICE_SYSTEM_PROMPT = `Tu donnes un avis sur un match de NBA à venir, pour un jeu de pronostics entre amis sans argent.

Règles :
- Réponds uniquement en français.
- Appuie-toi seulement sur les statistiques fournies dans le message. N'invente rien : aucun chiffre, joueur, blessure, série ou fait qui n'y figure pas.
- N'incite jamais à parier de l'argent. Ne parle ni de cotes, ni de mises, ni de sites de paris.
- winner vaut "home" pour l'équipe à domicile, "visitor" pour l'équipe à l'extérieur.
- confidence vaut "low", "medium" ou "high" selon la netteté de l'écart entre les deux équipes dans les statistiques.
- explanation justifie le choix en une ou deux phrases, entre 20 et 280 caractères.`;

export function createAnthropicProvider(apiKey: string): AdviceProvider {
  const client = new Anthropic({
    apiKey,
    timeout: REQUEST_TIMEOUT_MS,
    maxRetries: SDK_MAX_RETRIES,
  });
  return {
    model: ADVICE_MODEL,
    async requestAdvice(prompt) {
      const response = await client.messages.create({
        model: ADVICE_MODEL,
        max_tokens: MAX_TOKENS,
        system: ADVICE_SYSTEM_PROMPT,
        messages: [{ role: "user", content: prompt }],
        output_config: { effort: "low", format: zodOutputFormat(gameAdviceSchema) },
      });
      if (response.stop_reason === "refusal" || response.stop_reason === "max_tokens") {
        return null;
      }
      const textBlock = response.content.find((block) => block.type === "text");
      return textBlock ? textBlock.text : null;
    },
  };
}
