import {
  ASSISTANT_HISTORY_INPUT_MAX_MESSAGES,
  ASSISTANT_MESSAGE_MAX_LENGTH,
  type AssistantMessage,
} from "@repo/core";

export interface ConversationMessage {
  id: number;
  role: "user" | "assistant";
  content: string;
  // « failed » : réponse vide ou interrompue par une erreur.
  status: "streaming" | "done" | "failed";
}

// N'envoie que ce que la route accepte (sinon 400). Une réponse vide ou interrompue est écartée
// avec sa question, pour ne pas envoyer deux questions à la suite. Une réponse trop longue est
// coupée : coupée après le trim, elle commence par un caractère visible et ne devient pas vide.
export function buildHistory(messages: ConversationMessage[]): AssistantMessage[] {
  const history: AssistantMessage[] = [];
  for (let index = 0; index < messages.length - 1; index += 1) {
    const question = messages[index];
    const answer = messages[index + 1];
    if (question?.role !== "user" || answer?.role !== "assistant" || answer.status !== "done") {
      continue;
    }
    const content = answer.content.trim();
    if (content === "") {
      continue;
    }
    history.push(
      { role: "user", content: question.content },
      { role: "assistant", content: truncate(content, ASSISTANT_MESSAGE_MAX_LENGTH) },
    );
  }
  return history.slice(-ASSISTANT_HISTORY_INPUT_MAX_MESSAGES);
}

// Un emoji occupe deux unités UTF-16 : couper entre les deux laisserait une moitié d'emoji,
// que l'API de l'IA refuse. toWellFormed() le ferait, mais il n'est ni dans la lib TypeScript
// du projet (ES2022) ni dans Firefox 111, visé par Next.js.
function truncate(text: string, maxLength: number): string {
  const cut = text.slice(0, maxLength);
  const lastCode = cut.charCodeAt(cut.length - 1);
  const endsWithHalfEmoji = lastCode >= 0xd800 && lastCode <= 0xdbff;
  return endsWithHalfEmoji ? cut.slice(0, -1) : cut;
}
