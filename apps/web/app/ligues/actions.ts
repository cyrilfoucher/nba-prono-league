"use server";

import { leagueSchema } from "@repo/core";
import {
  createLeague,
  getLeagueByInviteCode,
  getLeagueCreatorUsername,
  joinLeague,
  prisma,
} from "@repo/db";
import { redirect } from "next/navigation";

import { readText } from "../components/form-data";
import { requireCurrentUser } from "../accounts/session";
import { DEMO_RESTRICTION_MESSAGES, isDemoLeagueCreator } from "../demo/accounts";
import { INVALID_LEAGUE_NAME_MESSAGE, type JoinLeagueFailure } from "./error-messages";
import { consumeJoinLeagueAttempt } from "./rate-limit";

export interface CreateLeagueState {
  name: string;
  nameError?: string;
  // Erreur qui ne concerne pas le champ, comme le refus au compte de démo.
  formError?: string;
}

export interface JoinLeagueState {
  code: string;
  error?: JoinLeagueFailure;
  // Ligue dont le joueur est déjà membre, pour lui proposer d'y aller.
  memberLeagueId?: string;
  tooManyAttemptsMessage?: string;
  // Refus au compte de démo.
  formError?: string;
}

// Une action serveur est appelable sans passer par la page : la session est revérifiée ici.
export async function createLeagueAction(
  _previousState: CreateLeagueState,
  formData: FormData,
): Promise<CreateLeagueState> {
  const user = await requireCurrentUser("/ligues/creer");
  const name = readText(formData, "name");
  if (user.isDemo) {
    return { name, formError: DEMO_RESTRICTION_MESSAGES.createLeague };
  }

  const result = leagueSchema.safeParse({ name });
  if (!result.success) {
    return { name, nameError: result.error.issues[0]?.message ?? INVALID_LEAGUE_NAME_MESSAGE };
  }

  const league = await createLeague(prisma, user.id, result.data);
  redirect(`/ligues/${league.id}`);
}

export async function joinLeagueAction(
  _previousState: JoinLeagueState,
  formData: FormData,
): Promise<JoinLeagueState> {
  const code = readText(formData, "code").trim();
  const user = await requireCurrentUser(
    code === "" ? "/ligues/rejoindre" : `/ligues/rejoindre/${encodeURIComponent(code)}`,
  );

  if (user.isDemo) {
    return { code, formError: DEMO_RESTRICTION_MESSAGES.joinLeague };
  }

  // Compté avant joinLeague : un essai refusé ne doit rien apprendre sur le code.
  const tooManyAttemptsMessage = await consumeJoinLeagueAttempt(user.id);
  if (tooManyAttemptsMessage !== null) {
    return { code, tooManyAttemptsMessage };
  }

  // Ligue de démo, repérée par son créateur : elle est vidée à chaque réinitialisation.
  // Le compte de démo est déjà refusé plus haut : ici, c'est un vrai compte.
  const creatorUsername = await getLeagueCreatorUsername(prisma, code);
  if (isDemoLeagueCreator(creatorUsername)) {
    return { code, error: "demo-league" };
  }

  const result = await joinLeague(prisma, user.id, code);
  if (result.ok) {
    redirect(`/ligues/${result.leagueId}`);
  }
  if (result.error === "already-member") {
    const league = await getLeagueByInviteCode(prisma, code);
    return { code, error: result.error, memberLeagueId: league?.id };
  }
  return { code, error: result.error };
}
