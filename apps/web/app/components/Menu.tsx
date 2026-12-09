"use client";

import Link from "next/link";
import { useEffect, useRef, type ComponentType, type CSSProperties, type SVGProps } from "react";

import { AccountMenu } from "../accounts/AccountMenu";
import type { DisplayUser } from "../accounts/session";
import type { Theme } from "../theme/theme";
import { ThemeSwitcher } from "../theme/ThemeSwitcher";
import { classNames } from "./class-names";
import {
  AssistantIcon,
  GamesIcon,
  LeaguesIcon,
  PicksIcon,
  ProfileIcon,
  RankingsIcon,
} from "./icons";
import styles from "./Menu.module.css";

interface MenuItem {
  label: string;
  Icon: ComponentType<SVGProps<SVGSVGElement>>;
  // Rubrique pas encore disponible quand href est absent.
  href?: string;
  // La rubrique reste marquée comme courante sur ses sous-pages (ex. /ligues/…).
  includesSubpages?: boolean;
}

const MENU_ITEMS: MenuItem[] = [
  { label: "Matchs", Icon: GamesIcon, href: "/" },
  { label: "Mes ligues", Icon: LeaguesIcon, href: "/ligues", includesSubpages: true },
  { label: "Classement NBA", Icon: RankingsIcon, href: "/classement" },
  { label: "Mes pronos", Icon: PicksIcon, href: "/pronos" },
  { label: "Assistant", Icon: AssistantIcon, href: "/assistant" },
  { label: "Profil", Icon: ProfileIcon, href: "/profil" },
];

function isCurrentItem(currentPath: string, href: string, includesSubpages: boolean): boolean {
  return currentPath === href || (includesSubpages && currentPath.startsWith(`${href}/`));
}

type ItemStyle = CSSProperties & Record<`--${string}`, number>;

interface MenuProps {
  id: string;
  open: boolean;
  currentPath: string;
  initialTheme: Theme;
  user: DisplayUser | null;
  // Appelée après un clic sur un lien du menu ou une déconnexion.
  onNavigate: () => void;
}

export function Menu({ id, open, currentPath, initialTheme, user, onNavigate }: MenuProps) {
  const firstLinkRef = useRef<HTMLAnchorElement>(null);
  const signInLinkRef = useRef<HTMLAnchorElement>(null);
  const isSignedIn = user !== null;

  // Connecté, on évite le bouton « Déconnexion » : un appui réflexe sur Entrée
  // déconnecterait l'utilisateur.
  useEffect(() => {
    if (!open) {
      return;
    }
    const target = isSignedIn ? firstLinkRef.current : signInLinkRef.current;
    target?.focus();
  }, [open, isSignedIn]);

  return (
    <div id={id} className={classNames(styles.menu, open && styles.open)} inert={!open}>
      <AccountMenu user={user} signInLinkRef={signInLinkRef} onNavigate={onNavigate} />
      <nav aria-label="Menu principal" className={styles.nav}>
        <ul className={styles.list}>
          {MENU_ITEMS.map(({ label, Icon, href, includesSubpages = false }, index) => {
            const style: ItemStyle = { "--item-index": index };
            return (
              <li key={label} className={styles.item} style={style}>
                {href === undefined ? (
                  <span className={classNames(styles.entry, styles.disabled)}>
                    <Icon className={styles.icon} />
                    <span className={styles.label}>{label}</span>
                    <span className={styles.soon}>Bientôt</span>
                  </span>
                ) : (
                  <Link
                    ref={index === 0 ? firstLinkRef : undefined}
                    href={href}
                    className={styles.entry}
                    aria-current={
                      isCurrentItem(currentPath, href, includesSubpages) ? "page" : undefined
                    }
                    onClick={onNavigate}
                  >
                    <Icon className={styles.icon} />
                    <span className={styles.label}>{label}</span>
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      </nav>
      <div className={styles.settings}>
        <ThemeSwitcher initialTheme={initialTheme} />
      </div>
    </div>
  );
}
