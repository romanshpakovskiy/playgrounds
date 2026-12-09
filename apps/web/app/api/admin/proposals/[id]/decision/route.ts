import { decideProposal as decideProposalInDatabase, getDb, ProposalAlreadyDecidedError, ProposalNotFoundError, type ProposalDecision } from "@playgrounds/db";
import {
  adminProposalDecisionSchema,
  CITIES,
  proposalIdSchema,
  type Proposal,
} from "@playgrounds/shared";

import { readAdminCredentials, type AdminCredentials } from "../../../../../../lib/admin/env";
import { requireAdmin } from "../../../../../../lib/admin/guard";
import { assertSameOrigin } from "../../../../../../lib/admin/origin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const JSON_HEADERS = {
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
};

const json = (body: unknown, status: number): Response =>
  new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });

/** Решатель заявки: внедряется в тестах, в приложении — запрос из packages/db. */
export type AdminProposalDecider = (id: string, decision: ProposalDecision) => Promise<Proposal>;

export type AdminProposalDecisionDependencies = {
  credentials: () => AdminCredentials | null;
  decider: AdminProposalDecider;
};

const defaultDependencies: AdminProposalDecisionDependencies = {
  credentials: readAdminCredentials,
  // Город пилота: заявки принимаются только в его пределах, площадка создаётся там же.
  decider: (id, decision) => decideProposalInDatabase(getDb(), id, decision, CITIES.minsk.slug),
};

/**
 * Решение по заявке: `approve` создаёт площадку и переносит фото, `reject` удаляет фото
 * и оставляет запись (спецификация 0004). Порядок защиты (ADR 0007/0009): Origin → сессия →
 * идентификатор и тело → решение. Повторное решение невозможно: 409. Наружу — только коды.
 */
export async function handleAdminProposalDecisionPost(
  request: Request,
  id: string,
  deps: AdminProposalDecisionDependencies = defaultDependencies,
): Promise<Response> {
  const originError = assertSameOrigin(request);
  if (originError !== null) {
    return originError;
  }

  const admin = await requireAdmin(request, { credentials: deps.credentials });
  if (admin instanceof Response) {
    return admin;
  }

  if (!proposalIdSchema.safeParse(id).success) {
    return json({ error: "invalid_request" }, 400);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid_request" }, 400);
  }
  const parsed = adminProposalDecisionSchema.safeParse(body);
  if (!parsed.success) {
    return json({ error: "invalid_request" }, 400);
  }

  try {
    const proposal = await deps.decider(id, parsed.data.decision);
    return json({ proposal }, 200);
  } catch (error) {
    if (error instanceof ProposalNotFoundError) {
      return json({ error: "proposal_not_found" }, 404);
    }
    if (error instanceof ProposalAlreadyDecidedError) {
      return json({ error: "proposal_already_decided" }, 409);
    }
    // В тексте ошибки может быть адрес базы — наружу отдаём только код.
    return json({ error: "database_unavailable" }, 503);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await context.params;
  return handleAdminProposalDecisionPost(request, id);
}
