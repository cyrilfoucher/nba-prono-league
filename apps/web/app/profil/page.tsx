import { getPredictionStats } from "@repo/core";
import { getProfileOfUser, getSeasonPredictionsOfUser, prisma } from "@repo/db";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";

import { requireCurrentUser } from "../accounts/session";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { DEMO_RESTRICTION_MESSAGES } from "../demo/accounts";
import { PredictionSummary } from "../pronos/PredictionSummary";
import { AccountDetails } from "./AccountDetails";
import { ChangePasswordForm } from "./ChangePasswordForm";
import { DeleteAccountForm } from "./DeleteAccountForm";
import styles from "./page.module.css";
import { isPasswordChanged, PASSWORD_CHANGED_PARAM } from "./password-changed";
import { ProfileLeagues } from "./ProfileLeagues";

export const metadata: Metadata = {
  title: "Profil · PronoLeague",
};

interface ProfilePageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function ProfilePage({ searchParams }: ProfilePageProps) {
  await connection();
  const user = await requireCurrentUser("/profil");
  const [profile, seasonPredictions] = await Promise.all([
    getProfileOfUser(prisma, user.id),
    getSeasonPredictionsOfUser(prisma, user.id),
  ]);
  // Session valide mais compte introuvable (supprimé entre-temps) : renvoyer vers la
  // connexion pourrait boucler, la session étant encore lue comme valide.
  if (profile === null) {
    notFound();
  }
  const stats = getPredictionStats(seasonPredictions);
  const passwordChanged = isPasswordChanged((await searchParams)[PASSWORD_CHANGED_PARAM]);

  return (
    <div className={styles.page}>
      <h1 className={styles.title}>Profil</h1>
      <div className={styles.grid}>
        <div className={styles.column}>
          <Card as="section" accent="var(--color-accent-gradient)" aria-labelledby="compte">
            <h2 id="compte" className={styles.sectionTitle}>
              Compte
            </h2>
            <AccountDetails
              displayName={user.displayName}
              email={profile.email}
              createdAt={profile.createdAt}
            />
          </Card>
          <Card as="section" aria-labelledby="mes-ligues">
            <h2 id="mes-ligues" className={styles.sectionTitle}>
              Mes ligues
            </h2>
            <ProfileLeagues leagues={profile.leagues} />
          </Card>
          <Card as="section" aria-labelledby="bilan">
            <h2 id="bilan" className={styles.sectionTitle}>
              Bilan
            </h2>
            <PredictionSummary stats={stats} />
            <Button href="/pronos" variant="secondary" className={styles.cardAction}>
              Voir mes pronos
            </Button>
          </Card>
        </div>
        <div className={styles.column}>
          <Card as="section" aria-labelledby="mot-de-passe">
            <h2 id="mot-de-passe" className={styles.sectionTitle}>
              Changer le mot de passe
            </h2>
            <ChangePasswordForm
              passwordChanged={passwordChanged}
              disabledReason={user.isDemo ? DEMO_RESTRICTION_MESSAGES.changePassword : undefined}
            />
          </Card>
          <Card as="section" accent="var(--color-loss)" aria-labelledby="zone-de-danger">
            <h2 id="zone-de-danger" className={styles.sectionTitle}>
              Supprimer le compte
            </h2>
            <DeleteAccountForm
              disabledReason={user.isDemo ? DEMO_RESTRICTION_MESSAGES.deleteAccount : undefined}
            />
          </Card>
        </div>
      </div>
    </div>
  );
}
