"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { withNextPath } from "../accounts/redirect";
import { Card } from "../components/Card";
import { FormError } from "../components/FormError";
import styles from "./AssistantChat.module.css";
import { consumeEvents } from "./consume-events";
import { buildHistory, type ConversationMessage } from "./conversation";
import { ConversationLog } from "./ConversationLog";
import { QuestionForm } from "./QuestionForm";
import { GENERIC_ASSISTANT_ERROR, sendQuestion, type AssistantError } from "./send-question";
import type { AssistantToolName } from "./stream-events";
import { SuggestedQuestions } from "./SuggestedQuestions";
import { THINKING_LABEL, TOOL_LABELS } from "./tool-labels";
import { ToolIndicator } from "./ToolIndicator";

const SIGN_IN_PATH = withNextPath("/connexion", "/assistant");

export function AssistantChat() {
  const [messages, setMessages] = useState<ConversationMessage[]>([]);
  const [question, setQuestion] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [activeTool, setActiveTool] = useState<AssistantToolName | null>(null);
  const [hasText, setHasText] = useState(false);
  const [error, setError] = useState<AssistantError | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const nextIdRef = useRef(0);
  // L'état React n'est à jour qu'au rendu suivant : deux appuis rapides sur Entrée
  // (requestSubmit ignore le bouton désactivé) passeraient tous les deux.
  const isSendingRef = useRef(false);

  // Quitter la page coupe la réponse en cours : le serveur arrête alors l'appel à l'IA.
  useEffect(() => () => abortRef.current?.abort(), []);

  function updateAnswer(id: number, update: (message: ConversationMessage) => ConversationMessage) {
    setMessages((current) =>
      current.map((message) => (message.id === id ? update(message) : message)),
    );
  }

  async function ask(rawQuestion: string) {
    const trimmedQuestion = rawQuestion.trim();
    if (trimmedQuestion === "" || isSendingRef.current) {
      return;
    }
    isSendingRef.current = true;
    const history = buildHistory(messages);
    const questionId = nextIdRef.current++;
    const answerId = nextIdRef.current++;
    setMessages((current) => [
      ...current,
      { id: questionId, role: "user", content: trimmedQuestion, status: "done" },
      { id: answerId, role: "assistant", content: "", status: "streaming" },
    ]);
    setQuestion("");
    setError(null);
    setActiveTool(null);
    setHasText(false);
    setIsSending(true);
    textareaRef.current?.focus();

    const controller = new AbortController();
    abortRef.current = controller;
    let failure: AssistantError | null = null;
    let streamStarted = false;
    try {
      const result = await sendQuestion(trimmedQuestion, history, controller.signal);
      if (result.ok) {
        streamStarted = true;
        const outcome = await consumeEvents(result.events, {
          onText: (text) => {
            setActiveTool(null);
            setHasText(true);
            updateAnswer(answerId, (message) => ({
              ...message,
              content: message.content + text,
            }));
          },
          onTool: (name) => {
            setActiveTool(name);
          },
        });
        if (!outcome.ok) {
          failure = { message: outcome.message, sessionExpired: false };
        }
      } else {
        failure = result.error;
      }
    } catch {
      if (controller.signal.aborted) {
        isSendingRef.current = false;
        return;
      }
      failure = { message: GENERIC_ASSISTANT_ERROR, sessionExpired: false };
    }

    // Refusée avant toute réponse (limite du jour, question invalide, réseau) : la question
    // revient dans le champ pour un nouvel essai, sauf si une autre a été tapée entre-temps.
    if (failure !== null && !streamStarted) {
      setQuestion((current) => (current === "" ? rawQuestion : current));
    }

    updateAnswer(answerId, (message) => ({
      ...message,
      status: failure === null && message.content.trim() !== "" ? "done" : "failed",
    }));
    setError(failure);
    setActiveTool(null);
    setIsSending(false);
    isSendingRef.current = false;
  }

  function submit(selectedQuestion: string) {
    void ask(selectedQuestion);
  }

  const indicatorLabel = !isSending
    ? null
    : activeTool !== null
      ? TOOL_LABELS[activeTool]
      : hasText
        ? null
        : THINKING_LABEL;

  return (
    <Card className={styles.chat}>
      <ConversationLog messages={messages} isSending={isSending} />
      {messages.length === 0 && <SuggestedQuestions disabled={isSending} onSelect={submit} />}
      <ToolIndicator label={indicatorLabel} />
      {error !== null && (
        <div className={styles.error}>
          <FormError message={error.message} />
          {error.sessionExpired && (
            <Link href={SIGN_IN_PATH} className={styles.signIn}>
              Se reconnecter
            </Link>
          )}
        </div>
      )}
      <QuestionForm
        question={question}
        isSending={isSending}
        textareaRef={textareaRef}
        onQuestionChange={setQuestion}
        onSubmit={() => {
          submit(question);
        }}
      />
    </Card>
  );
}
