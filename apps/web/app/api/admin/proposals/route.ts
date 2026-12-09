import { listProposals, getDb } from "@playgrounds/db";
import { adminProposalsQuerySchema, type Proposal, type ProposalStatus } from "@playgrounds/shared";

import { readAdminCredentials, type AdminCredentials } from "../../../../lib/admin/env";
import { requireAdmin } from "../../../../lib/admin/guard";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const JSON_HEADERS = {
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
};

const json = (body: unknown, status: number): Response =>
  new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });

/** Читатель очереди: внедряется в тестах, в приложении — запрос из packages/db. */
export type AdminProposalLister = (status: ProposalStatus) => Promise<Proposal[]>;

export type AdminProposalsDependencies = {
  credentials: () => AdminCredentials | null;
  lister: AdminProposalLister;
};

const defaultDependencies: AdminProposalsDependencies = {
  credentials: readAdminCredentials,
  lister: (status) => listProposals(getDb(), status),
};

/**
 * Очередь модерации `GET /api/admin/proposals?status=pending`: только администратору
 * (ADR 0007), ответ не кэшируется — очередь перечитывается после каждого решения (ADR 0009).
 */
export async function handleAdminProposalsGet(
  request: Request,
  deps: AdminProposalsDependencies = defaultDependencies,
): Promise<Response> {
  const admin = await requireAdmin(request, { credentials: deps.credentials });
  if (admin instanceof Response) {
    return admin;
  }

  const query = new URL(request.url).searchParams;
  // Строгая схема видит весь запрос: посторонние параметры — не наш контракт.
  const parsed = adminProposalsQuerySchema.safeParse(Object.fromEntries(query.entries()));
  if (!parsed.success) {
    return json({ error: "invalid_request" }, 400);
  }

  try {
    const proposals = await deps.lister(parsed.data.status);
    return json({ proposals }, 200);
  } catch {
    // В тексте ошибки может быть адрес базы — наружу отдаём только код.
    return json({ error: "database_unavailable" }, 503);
  }
}

export async function GET(request: Request): Promise<Response> {
  return handleAdminProposalsGet(request);
}
