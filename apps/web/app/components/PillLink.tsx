import Link from "next/link";
import type { ComponentProps } from "react";

import { classNames } from "./class-names";
import styles from "./PillLink.module.css";

type PillLinkProps = Omit<ComponentProps<typeof Link>, "href" | "aria-current"> & {
  href: string;
  selected: boolean;
  // "page" pour une navigation entre pages, "true" pour un filtre dans une même page.
  current?: "page" | "true";
};

export function PillLink({ selected, current = "page", className, ...linkProps }: PillLinkProps) {
  return (
    <Link
      className={classNames(styles.pill, selected && styles.selected, className)}
      aria-current={selected ? current : undefined}
      {...linkProps}
    />
  );
}
