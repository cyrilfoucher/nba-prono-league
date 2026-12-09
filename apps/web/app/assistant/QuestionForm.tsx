import { ASSISTANT_QUESTION_MAX_LENGTH } from "@repo/core";
import type { RefObject } from "react";

import { Button } from "../components/Button";
import { TextAreaField } from "../components/TextAreaField";
import styles from "./QuestionForm.module.css";

interface QuestionFormProps {
  question: string;
  isSending: boolean;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  onQuestionChange: (question: string) => void;
  onSubmit: () => void;
}

export function QuestionForm({
  question,
  isSending,
  textareaRef,
  onQuestionChange,
  onSubmit,
}: QuestionFormProps) {
  const isEmpty = question.trim() === "";

  return (
    <form
      className={styles.form}
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <TextAreaField
        label="Question"
        name="question"
        value={question}
        onChange={onQuestionChange}
        maxLength={ASSISTANT_QUESTION_MAX_LENGTH}
        hint={`${String(question.length)} / ${String(ASSISTANT_QUESTION_MAX_LENGTH)} caractères · Entrée pour envoyer, Maj+Entrée pour aller à la ligne`}
        textareaRef={textareaRef}
        onKeyDown={(event) => {
          // isComposing : Entrée valide un caractère en cours de saisie (accents, clavier asiatique).
          if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }
        }}
      />
      <div className={styles.actions}>
        <Button type="submit" disabled={isSending || isEmpty}>
          {isSending ? "Réponse en cours…" : "Envoyer"}
        </Button>
      </div>
    </form>
  );
}
