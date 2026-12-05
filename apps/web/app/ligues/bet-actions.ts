"use server";

import { betSchema, getCurrentParisDay, isBetStartAllowed, type BetInput } from "@repo/core";
import {
  createBet,
  joinBet,
  leaveBet,
  prisma,
  type CreateBetResult,
  type JoinBetResult,
  type LeaveBetResult,
} from "@repo/db";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requireCurrentUser } from "../accounts/session";
import { readText } from "../components/form-data";
import { DEMO_RESTRICTION_MESSAGES } from "../demo/accounts";

type BetField = keyof BetInput;

export interface CreateBetState {
  stake: string;
  startDay: string;
  endDay: string;
  fieldErrors?: Partial<Record<BetField, string>>;
  // Erreur qui ne concerne pas un champ, comme le refus au compte de démo.
  formError?: string;
}

export interface BetMembershipState {
  error?: string;
}

const BET_FIELDS: readonly BetField[] = ["stake", "startDay", "endDay"];

type CreateBetFailure = Extract<CreateBetResult, { ok: false }>["error"];
type JoinBetFailure = Extract<JoinBetResult, { ok: false }>["error"];
type LeaveBetFailure = Extract<LeaveBetResult, { ok: false }>["error"];

const START_TOO_EARLY_MESSAGE = "Un pari commence au plus tôt demain.";

const CREATE_BET_MESSAGES: Record<CreateBetFailure, string> = {
  "start-not-allowed": START_TOO_EARLY_MESSAGE,
  "league-not-found": "Cette ligue est introuvable.",
  "not-creator": "Seul le créateur de la ligue peut lancer un pari.",
  "bet-already-open": "Un pari est déjà à venir ou en cours dans cette ligue.",
};

const BET_NOT_FOUND_MESSAGE = "Ce pari est introuvable.";
const BET_NOT_OPEN_MESSAGE = "Ce pari a commencé : les inscriptions sont fermées.";

const JOIN_BET_MESSAGES: Record<JoinBetFailure, string> = {
  "bet-not-found": BET_NOT_FOUND_MESSAGE,
  // Même message que pour un pari inexistant : un non-membre n'apprend rien du pari.
  "not-member": BET_NOT_FOUND_MESSAGE,
  "bet-not-open": BET_NOT_OPEN_MESSAGE,
  "already-participant": "Inscription déjà faite à ce pari.",
};

const LEAVE_BET_MESSAGES: Record<LeaveBetFailure, string> = {
  "bet-not-found": BET_NOT_FOUND_MESSAGE,
  "not-member": BET_NOT_FOUND_MESSAGE,
  "bet-not-open": BET_NOT_OPEN_MESSAGE,
  "not-participant": "Aucune inscription à ce pari.",
};

function isBetField(value: PropertyKey | undefined): value is BetField {
  return BET_FIELDS.some((field) => field === value);
}

function leaguePath(leagueId: string): string {
  return leagueId === "" ? "/ligues" : `/ligues/${encodeURIComponent(leagueId)}`;
}

// Une action serveur est appelable sans passer par la page : la session est revérifiée ici.
export async function createBetAction(
  _previousState: CreateBetState,
  formData: FormData,
): Promise<CreateBetState> {
  const leagueId = readText(formData, "leagueId");
  const user = await requireCurrentUser(leaguePath(leagueId));
  const values = {
    stake: readText(formData, "stake"),
    startDay: readText(formData, "startDay"),
    endDay: readText(formData, "endDay"),
  };
  if (user.isDemo) {
    return { ...values, formError: DEMO_RESTRICTION_MESSAGES.createBet };
  }

  const result = betSchema.safeParse(values);
  if (!result.success) {
    const fieldErrors: Partial<Record<BetField, string>> = {};
    for (const issue of result.error.issues) {
      const field = issue.path[0];
      if (isBetField(field) && fieldErrors[field] === undefined) {
        fieldErrors[field] = issue.message;
      }
    }
    return { ...values, fieldErrors };
  }

  const today = getCurrentParisDay();
  if (!isBetStartAllowed(result.data.startDay, today)) {
    return { ...values, fieldErrors: { startDay: START_TOO_EARLY_MESSAGE } };
  }

  const created = await createBet(prisma, leagueId, user.id, result.data, today);
  if (!created.ok) {
    return { ...values, formError: CREATE_BET_MESSAGES[created.error] };
  }
  redirect(leaguePath(leagueId));
}

// Le compte de démo peut s'inscrire et se retirer : seul le lancement lui est refusé.
export async function joinBetAction(
  _previousState: BetMembershipState,
  formData: FormData,
): Promise<BetMembershipState> {
  const user = await requireCurrentUser("/ligues");
  const result = await joinBet(prisma, readText(formData, "betId"), user.id, getCurrentParisDay());
  if (!result.ok) {
    return { error: JOIN_BET_MESSAGES[result.error] };
  }
  revalidatePath(leaguePath(result.leagueId));
  return {};
}

export async function leaveBetAction(
  _previousState: BetMembershipState,
  formData: FormData,
): Promise<BetMembershipState> {
  const user = await requireCurrentUser("/ligues");
  const result = await leaveBet(prisma, readText(formData, "betId"), user.id, getCurrentParisDay());
  if (!result.ok) {
    return { error: LEAVE_BET_MESSAGES[result.error] };
  }
  revalidatePath(leaguePath(result.leagueId));
  return {};
}
