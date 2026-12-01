import Link from "next/link";

import styles from "./MyLeaguesLink.module.css";

export function MyLeaguesLink() {
  return (
    <Link href="/ligues" className={styles.link}>
      <span aria-hidden="true">← </span>
      Mes ligues
    </Link>
  );
}
