import {
  detectPhotoFormat,
  isWithinPilotCity,
  PROPOSAL_RULES,
  proposalCreatedSchema,
  proposalErrorsSchema,
  sitesResponseSchema,
  SITE_LIMITS,
  siteInputSchema,
  toProposalFieldErrors,
  type Coordinate,
  type ProposalFieldError,
  type ProposalFieldReason,
  type SiteInput,
} from "@playgrounds/shared";

export type SendProposalResult =
  | { ok: true; id: string }
  | { ok: false; kind: "fields"; errors: ProposalFieldError[] }
  | { ok: false; kind: "limit" }
  | { ok: false; kind: "unavailable" };

/** Служебные поля антибота: время заполнения и значение скрытой ловушки. */
export type ProposalAntibot = {
  /** Сколько миллисекунд прошло от открытия формы до отправки. */
  elapsedMs: number;
  /** Значение скрытого поля-ловушки: у человека оно пустое или не задано. */
  website?: string;
};

/** Возможный дубль рядом с точкой: подсказка о нём отправку не блокирует. */
export type NearbyDuplicate = {
  name: string | null;
  distanceMeters: number;
};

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
 * Отправляет заявку на новую площадку: поле `data` — JSON, необязательное фото — файл,
 * плюс служебные поля антибота (ADR 0008). Данные проверяются той же схемой, что и на
 * сервере, а точка — ещё и границами города, поэтому явный брак не уходит в сеть.
 * `send` передаётся параметром — тестам не нужен настоящий fetch.
 */
export const sendProposal = async (
  input: SiteInput,
  photo: File | null,
  antibot: ProposalAntibot,
  send: typeof fetch = fetch,
): Promise<SendProposalResult> => {
  const checked = siteInputSchema.safeParse(input);
  if (!checked.success) {
    return { ok: false, kind: "fields", errors: toProposalFieldErrors(checked.error) };
  }
  // Границы города — общая константа с сервером: точку вне Минска в сеть не отправляем.
  if (!isWithinPilotCity(checked.data.location)) {
    return {
      ok: false,
      kind: "fields",
      errors: [
        {
          field: "location",
          reason: "outside_city",
          message: "The point is outside the pilot city.",
        },
      ],
    };
  }

  const body = new FormData();
  body.append("data", JSON.stringify(checked.data));
  body.append(PROPOSAL_RULES.elapsedField, String(antibot.elapsedMs));
  body.append(PROPOSAL_RULES.honeypotField, antibot.website ?? "");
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

/**
 * Ищет площадку рядом с точкой: возможный дубль в радиусе из общих правил (ADR 0008).
 * Недоступный поиск — не причина не отправлять заявку: возвращается null.
 */
export const findNearbyDuplicate = async (
  location: Coordinate,
  send: typeof fetch = fetch,
): Promise<NearbyDuplicate | null> => {
  const query = new URLSearchParams({
    lon: String(location.lon),
    lat: String(location.lat),
    radius: String(PROPOSAL_RULES.duplicateRadiusMeters),
    limit: "1",
  });
  try {
    const response = await send(`/api/sites?${query.toString()}`, { method: "GET" });
    if (!response.ok) {
      return null;
    }
    const parsed = sitesResponseSchema.safeParse(await response.json());
    if (!parsed.success) {
      return null;
    }
    const [nearest] = parsed.data.sites;
    return nearest === undefined
      ? null
      : { name: nearest.name, distanceMeters: nearest.distanceMeters };
  } catch {
    return null;
  }
};
