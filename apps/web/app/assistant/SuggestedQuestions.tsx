import styles from "./SuggestedQuestions.module.css";

export const SUGGESTED_QUESTIONS = [
  "Pourquoi je suis dernier du pari ?",
  "Comment vont les Lakers ce soir ?",
  "Qui est premier de ma ligue ?",
];

interface SuggestedQuestionsProps {
  disabled: boolean;
  onSelect: (question: string) => void;
}

export function SuggestedQuestions({ disabled, onSelect }: SuggestedQuestionsProps) {
  return (
    <div className={styles.suggestions}>
      <p id="suggested-questions-title" className={styles.title}>
        Exemples de questions
      </p>
      <ul aria-labelledby="suggested-questions-title" className={styles.list}>
        {SUGGESTED_QUESTIONS.map((question) => (
          <li key={question}>
            <button
              type="button"
              className={styles.suggestion}
              disabled={disabled}
              onClick={() => {
                onSelect(question);
              }}
            >
              {question}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
