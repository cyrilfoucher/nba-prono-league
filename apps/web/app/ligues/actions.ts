"use server";

import { joinLeagueSchema, leagueSchema, type JoinLeagueInput } from "@repo/core";
import { createLeague, getLeagueInvitation, joinLeague, prisma } from "@repo/db";
import { redirect } from "next/navigation";

import { readText } from "../components/form-data";
import { requireCurrentUser, type CurrentUser } from "../accounts/session";
import { DEMO_RESTRICTION_MESSAGES, isDemoLeagueCreator } from "../demo/accounts";
import { INVALID_LEAGUE_NAME_MESSAGE, type JoinLeagueFailure } from "./error-messages";
import { getInvitationPath } from "./invitation-path";
import { consumeJoinLeagueAttempt } from "./rate-limit";

export interface CreateLeagueState {
  name: string;
  nameError?: string;
  // Erreur qui ne concerne pas le champ, comme le refus au compte de démo.
  formError?: string;
}

export interface JoinLeagueState {
  creatorUsername: string;
  code: string;
  creatorUsernameError?: string;
  codeError?: string;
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

type JoinLeagueCheck =
  | { ok: true; user: CurrentUser; input: JoinLeagueInput; fields: JoinLeagueState }
  | { ok: false; state: JoinLeagueState };

// Étapes communes aux deux actions, avant toute recherche de la ligue.
async function checkJoinLeagueRequest(formData: FormData): Promise<JoinLeagueCheck> {
  const fields = {
    creatorUsername: readText(formData, "creatorUsername").trim(),
    code: readText(formData, "code").trim(),
  };
  const user = await requireCurrentUser(
    fields.creatorUsername !== "" && fields.code !== ""
      ? getInvitationPath(fields.creatorUsername, fields.code)
      : "/ligues/rejoindre",
  );

  if (user.isDemo) {
    return { ok: false, state: { ...fields, formError: DEMO_RESTRICTION_MESSAGES.joinLeague } };
  }

  // Une saisie mal formée ne compte pas d'essai : elle n'apprend rien sur les ligues.
  const result = joinLeagueSchema.safeParse(fields);
  if (!result.success) {
    const state: JoinLeagueState = { ...fields };
    for (const issue of result.error.issues) {
      if (issue.path[0] === "creatorUsername") {
        state.creatorUsernameError ??= issue.message;
      } else if (issue.path[0] === "code") {
        state.codeError ??= issue.message;
      }
    }
    return { ok: false, state };
  }

  // Compté avant la recherche : un essai refusé ne doit rien apprendre sur la ligue.
  const tooManyAttemptsMessage = await consumeJoinLeagueAttempt(user.id);
  if (tooManyAttemptsMessage !== null) {
    return { ok: false, state: { ...fields, tooManyAttemptsMessage } };
  }

  // Ligue de démo, repérée par son créateur : elle est vidée à chaque réinitialisation.
  // Le compte de démo est déjà refusé plus haut : ici, c'est un vrai compte.
  if (isDemoLeagueCreator(result.data.creatorUsername)) {
    return { ok: false, state: { ...fields, error: "demo-league" } };
  }

  return { ok: true, user, input: result.data, fields };
}

// Formulaire de /ligues/rejoindre : mène à la confirmation, sans faire entrer.
export async function findLeagueToJoinAction(
  _previousState: JoinLeagueState,
  formData: FormData,
): Promise<JoinLeagueState> {
  const check = await checkJoinLeagueRequest(formData);
  if (!check.ok) {
    return check.state;
  }

  const invitation = await getLeagueInvitation(prisma, check.input);
  if (invitation === null) {
    return { ...check.fields, error: "league-not-found" };
  }
  redirect(getInvitationPath(check.input.creatorUsername, check.input.code));
}

// Bouton de la page de confirmation : fait entrer dans la ligue.
export async function joinLeagueAction(
  _previousState: JoinLeagueState,
  formData: FormData,
): Promise<JoinLeagueState> {
  const check = await checkJoinLeagueRequest(formData);
  if (!check.ok) {
    return check.state;
  }

  const result = await joinLeague(prisma, check.user.id, check.input);
  if (result.ok) {
    redirect(`/ligues/${result.leagueId}`);
  }
  if (result.error === "already-member") {
    const league = await getLeagueInvitation(prisma, check.input);
    return { ...check.fields, error: result.error, memberLeagueId: league?.id };
  }
  return { ...check.fields, error: result.error };
}
