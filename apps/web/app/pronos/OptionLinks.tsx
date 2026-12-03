import { PillLink } from "../components/PillLink";
import styles from "./OptionLinks.module.css";

export interface LinkOption {
  key: string;
  label: string;
  href: string;
  isSelected: boolean;
}

interface OptionLinksProps {
  id: string;
  label: string;
  options: LinkOption[];
}

// Choix sous forme de liens : fonctionne sans JavaScript, l'adresse porte la sélection.
export function OptionLinks({ id, label, options }: OptionLinksProps) {
  return (
    <div className={styles.group} role="group" aria-labelledby={id}>
      <span id={id} className={styles.label}>
        {label}
      </span>
      <ul className={styles.options}>
        {options.map((option) => (
          <li key={option.key}>
            <PillLink href={option.href} selected={option.isSelected} current="true">
              {option.label}
            </PillLink>
          </li>
        ))}
      </ul>
    </div>
  );
}
