"use client";

import { useEffect, useRef } from "react";

import { ChatMessage } from "./ChatMessage";
import type { ConversationMessage } from "./conversation";
import styles from "./ConversationLog.module.css";

interface ConversationLogProps {
  messages: ConversationMessage[];
  isSending: boolean;
}

// aria-busy pendant le streaming : les lecteurs d'écran annoncent la réponse une fois
// terminée plutôt que morceau par morceau.
export function ConversationLog({ messages, isSending }: ConversationLogProps) {
  const endRef = useRef<HTMLDivElement>(null);
  const visibleMessages = messages.filter((message) => message.content !== "");

  // Suit la réponse pendant qu'elle s'écrit. Défilement instantané : une animation relancée
  // à chaque morceau de texte serait saccadée.
  useEffect(() => {
    if (isSending) {
      endRef.current?.scrollIntoView({ block: "nearest" });
    }
  }, [messages, isSending]);

  return (
    <div
      role="log"
      aria-live="polite"
      aria-busy={isSending}
      aria-label="Conversation avec l'assistant"
    >
      {visibleMessages.length > 0 && (
        <ul className={styles.list}>
          {visibleMessages.map((message) => (
            <ChatMessage key={message.id} role={message.role} content={message.content} />
          ))}
        </ul>
      )}
      <div ref={endRef} />
    </div>
  );
}
