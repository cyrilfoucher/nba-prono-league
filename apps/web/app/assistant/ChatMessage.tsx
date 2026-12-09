import { classNames } from "../components/class-names";
import styles from "./ChatMessage.module.css";

interface ChatMessageProps {
  role: "user" | "assistant";
  content: string;
}

// Texte brut : l'assistant répond sans Markdown, les retours à la ligne sont gardés en CSS.
export function ChatMessage({ role, content }: ChatMessageProps) {
  return (
    <li className={classNames(styles.message, role === "user" ? styles.user : styles.assistant)}>
      <span className="visually-hidden">
        {role === "user" ? "Question : " : "Réponse de l'assistant : "}
      </span>
      {content}
    </li>
  );
}
