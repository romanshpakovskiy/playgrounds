import {
  detectPhotoFormat,
  proposalCreatedSchema,
  proposalErrorsSchema,
  SITE_LIMITS,
  siteInputSchema,
  toProposalFieldErrors,
  type ProposalFieldError,
  type ProposalFieldReason,
  type SiteInput,
} from "@playgrounds/shared";

export type SendProposalResult =
  | { ok: true; id: string }
  | { ok: false; kind: "fields"; errors: ProposalFieldError[] }
  | { ok: false; kind: "limit" }
  | { ok: false; kind: "unavailable" };

/**
 * Почему файл не стоит отправлять: размер и формат видны до отправки (формат — по первым
 * байтам, той же проверкой, что делает сервер). null — файл можно отправлять; окончательное
 * решение за сервером, он декодирует снимок целиком.
 */
export const photoIssue = async (file: Blob): Promise<ProposalFieldReason | null> => {
  if (file.size > SITE_LIMITS.photoBytes) {
    return "photo_too_large";
  }
  if (detectPhotoFormat(new Uint8Array(await file.slice(0, 12).arrayBuffer())) === null) {
    return "photo_type";
  }
  return null;
};

/**
 * Отправляет заявку на новую площадку: поле `data` — JSON, необязательное фото — файл.
 * Данные проверяются той же схемой, что и на сервере, поэтому явный брак не уходит в сеть.
 * `send` передаётся параметром — тестам не нужен настоящий fetch.
 */
export const sendProposal = async (
  input: SiteInput,
  photo: File | null,
  send: typeof fetch = fetch,
): Promise<SendProposalResult> => {
  const checked = siteInputSchema.safeParse(input);
  if (!checked.success) {
    return { ok: false, kind: "fields", errors: toProposalFieldErrors(checked.error) };
  }

  const body = new FormData();
  body.append("data", JSON.stringify(checked.data));
  if (photo) {
    body.append("photo", photo);
  }

  try {
    const response = await send("/api/proposals", { method: "POST", body });

    if (response.status === 201) {
      const created = proposalCreatedSchema.safeParse(await response.json());
      return created.success ? { ok: true, id: created.data.id } : { ok: false, kind: "unavailable" };
    }
    if (response.status === 400) {
      const rejected = proposalErrorsSchema.safeParse(await response.json());
      return rejected.success
        ? { ok: false, kind: "fields", errors: rejected.data.errors }
        : { ok: false, kind: "unavailable" };
    }
    if (response.status === 429) {
      return { ok: false, kind: "limit" };
    }
    return { ok: false, kind: "unavailable" };
  } catch {
    return { ok: false, kind: "unavailable" };
  }
};
