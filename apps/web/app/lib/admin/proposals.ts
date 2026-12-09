import {
  adminProposalDecisionResponseSchema,
  adminProposalsResponseSchema,
  type Proposal,
} from "@playgrounds/shared";

/**
 * Клиент админской модерации (ADR 0009): данные приходят только через `/api/admin/*`
 * за сессией; при 401 вызывающий компонент обновляет страницу — сервер вернёт форму входа.
 */

/** Снимок заявки до решения: публичный маршрут его не отдаёт (ADR 0009). */
export const adminPhotoUrl = (id: string): string => `/api/admin/photos/${id}`;

export type PendingProposalsResult =
  | { ok: true; proposals: Proposal[] }
  | { ok: false; kind: "unauthorized" }
  | { ok: false; kind: "unavailable" };

/** Очередь ожидающих заявок; ответ проверяется схемой из общего пакета. */
export const fetchPendingProposals = async (
  send: typeof fetch = fetch,
): Promise<PendingProposalsResult> => {
  try {
    const response = await send("/api/admin/proposals?status=pending", { method: "GET" });
    if (response.status === 401) {
      return { ok: false, kind: "unauthorized" };
    }
    if (!response.ok) {
      return { ok: false, kind: "unavailable" };
    }
    const parsed = adminProposalsResponseSchema.safeParse(await response.json());
    return parsed.success
      ? { ok: true, proposals: parsed.data.proposals }
      : { ok: false, kind: "unavailable" };
  } catch {
    return { ok: false, kind: "unavailable" };
  }
};

/** Чем закончилось решение: успешный случай и виды отказов, которые UI поясняет. */
export type DecisionOutcome =
  | { ok: true; proposal: Proposal }
  | { ok: false; kind: "unauthorized" | "already_decided" | "not_found" | "unavailable" };

/** Решение по заявке: «approve» или «reject» (спецификация 0004). */
export const decideProposal = async (
  id: string,
  decision: "approve" | "reject",
  send: typeof fetch = fetch,
): Promise<DecisionOutcome> => {
  try {
    const response = await send(`/api/admin/proposals/${id}/decision`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ decision }),
    });
    if (response.status === 401) {
      return { ok: false, kind: "unauthorized" };
    }
    if (response.status === 409) {
      return { ok: false, kind: "already_decided" };
    }
    if (response.status === 404) {
      return { ok: false, kind: "not_found" };
    }
    if (!response.ok) {
      return { ok: false, kind: "unavailable" };
    }
    const parsed = adminProposalDecisionResponseSchema.safeParse(await response.json());
    return parsed.success
      ? { ok: true, proposal: parsed.data.proposal }
      : { ok: false, kind: "unavailable" };
  } catch {
    return { ok: false, kind: "unavailable" };
  }
};
