import { parseHistoryPageSize } from "@repo/core";
import { getMemberPredictionsInLeague, prisma, type MemberPredictions } from "@repo/db";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { cache } from "react";

import { requireCurrentUser, type CurrentUser } from "../../../../accounts/session";
import { BackLink } from "../../../../components/BackLink";
import { Card } from "../../../../components/Card";
import { EmptyState } from "../../../../components/EmptyState";
import { NOT_FOUND_TITLE } from "../../../../not-found-title";
import { HISTORY_PARAMS } from "../../../../pronos/history-href";
import { HistoryPagination } from "../../../../pronos/HistoryPagination";
import { PredictionList } from "../../../../pronos/PredictionList";
import { readParam, type SearchParams } from "../../../../search-params";
import { BET_PARAM, memberPredictionsHref } from "../../../member-predictions-href";
import { decodeUrlParam } from "../../../url-param";
import styles from "./page.module.css";

interface MemberPageProps {
  params: Promise<{ id: string; memberId: string }>;
  searchParams: Promise<SearchParams>;
}

interface MemberRequest {
  leagueId: string;
  memberId: string;
  betId: string | undefined;
  page: string | undefined;
  pageSize: string | undefined;
}

// null si un segment de l'adresse est mal encodé : la page est alors introuvable.
async function readRequest({
  params,
  searchParams,
}: MemberPageProps): Promise<MemberRequest | null> {
  const segments = await params;
  const query = await searchParams;
  const leagueId = decodeUrlParam(segments.id);
  const memberId = decodeUrlParam(segments.memberId);
  if (leagueId === null || memberId === null) {
    return null;
  }
  return {
    leagueId,
    memberId,
    betId: readParam(query, BET_PARAM),
    page: readParam(query, HISTORY_PARAMS.page),
    pageSize: readParam(query, HISTORY_PARAMS.pageSize),
  };
}

// cache() : generateMetadata et la page partagent la même lecture pendant un rendu.
const loadMemberPredictions = cache(
  async (
    leagueId: string,
    memberId: string,
    betId: string | undefined,
    page: string | undefined,
    pageSize: string | undefined,
  ): Promise<{ data: MemberPredictions | null; user: CurrentUser }> => {
    const user = await requireCurrentUser(memberPredictionsHref({ leagueId, memberId, betId }));
    const data = await getMemberPredictionsInLeague(prisma, leagueId, user.id, memberId, {
      betId,
      page,
      pageSize,
    });
    return { data, user };
  },
);

async function load(
  request: MemberRequest | null,
): Promise<{ data: MemberPredictions | null; user: CurrentUser | null }> {
  if (request === null) {
    return { data: null, user: null };
  }
  const { leagueId, memberId, betId, page, pageSize } = request;
  return loadMemberPredictions(leagueId, memberId, betId, page, pageSize);
}

// Même titre que la 404 quand rien n'est renvoyé : ni la ligue ni le joueur ne sont révélés.
export async function generateMetadata(props: MemberPageProps): Promise<Metadata> {
  await connection();
  const { data } = await load(await readRequest(props));
  return {
    title: data === null ? NOT_FOUND_TITLE : `Pronos de ${data.member.username} · PronoLeague`,
  };
}

export default async function MemberPredictionsPage(props: MemberPageProps) {
  await connection();
  const request = await readRequest(props);
  const { data, user } = await load(request);
  if (request === null || data === null || user === null) {
    notFound();
  }
  const { leagueId, betId } = request;
  const { member, predictions, page, pageCount } = data;
  const pageSize = parseHistoryPageSize(request.pageSize);
  const isOwnPage = member.id === user.id;

  return (
    <div className={styles.page}>
      <BackLink href={`/ligues/${encodeURIComponent(leagueId)}`} label="Retour à la ligue" />
      <div className={styles.header}>
        <h1 className={styles.title}>{member.username}</h1>
        {betId !== undefined && (
          <p className={styles.notice}>Pronos limités à la période du pari.</p>
        )}
      </div>
      <Card as="section" aria-labelledby="pronos-membre">
        <h2 id="pronos-membre" className={styles.sectionTitle}>
          Pronos
        </h2>
        {predictions.length === 0 ? (
          <EmptyState
            message="Aucun prono à afficher"
            description={
              isOwnPage ? undefined : "Le prono d'un joueur apparaît au coup d'envoi du match."
            }
          />
        ) : (
          <>
            <PredictionList predictions={predictions} />
            <HistoryPagination
              page={page}
              pageCount={pageCount}
              label="Pages des pronos"
              pageHref={(target) =>
                memberPredictionsHref({
                  leagueId,
                  memberId: member.id,
                  betId,
                  page: target,
                  pageSize,
                })
              }
            />
          </>
        )}
      </Card>
    </div>
  );
}
