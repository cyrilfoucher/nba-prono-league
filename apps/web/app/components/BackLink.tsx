import Link from "next/link";

import styles from "./BackLink.module.css";

interface BackLinkProps {
  href: string;
  label: string;
}

// Lien de retour vers la page parente, en haut de page.
export function BackLink({ href, label }: BackLinkProps) {
  return (
    <Link href={href} className={styles.link}>
      <span aria-hidden="true">← </span>
      {label}
    </Link>
  );
}
