import type { Metadata } from "next";
import { connection } from "next/server";

import { requireCurrentUser } from "../accounts/session";
import { AssistantChat } from "./AssistantChat";
import styles from "./page.module.css";

export const metadata: Metadata = {
  title: "Assistant · PronoLeague",
};

export default async function AssistantPage() {
  await connection();
  await requireCurrentUser("/assistant");

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1 className={styles.title}>Assistant</h1>
        <p className={styles.intro}>
          Questions sur les pronostics, les ligues, les paris entre membres et les équipes NBA. Les
          réponses s'appuient uniquement sur les données de l'appli.
        </p>
      </div>
      <AssistantChat />
    </div>
  );
}
