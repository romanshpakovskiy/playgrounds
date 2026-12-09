import {
  adminSiteCreatedSchema,
  adminSiteErrorsSchema,
  isWithinPilotCity,
  siteInputSchema,
  sitePatchSchema,
  toProposalFieldErrors,
  type ProposalFieldError,
  type SiteInput,
  type SitePatch,
  type SiteSummary,
} from "@playgrounds/shared";

/**
 * Клиент прямого добавления площадки (ADR 0010): данные уходят только на
 * `/api/admin/sites` за сессией; при 401 вызывающая оболочка обновляет страницу —
 * сервер возвращает форму входа.
 */

/** Чем закончилось добавление площадки: успех и виды отказов, которые UI поясняет. */
export type SendSiteResult =
  | { ok: true; site: SiteSummary }
  | { ok: false; kind: "fields"; errors: ProposalFieldError[] }
  | { ok: false; kind: "unauthorized" }
  | { ok: false; kind: "unavailable" };

/**
 * Отправляет площадку администратора: поле `data` — JSON, необязательное фото — файл
 * (спецификация 0004: тот же формат, что у заявки). Служебных полей антибота нет:
 * админский маршрут их не проверяет (ADR 0010 §4). Данные проверяются той же схемой,
 * а точка — ещё и границами города, поэтому явный брак не уходит в сеть.
 * `send` передаётся параметром — тестам не нужен настоящий fetch.
 */
export const sendSite = async (
  input: SiteInput,
  photo: File | null,
  send: typeof fetch = fetch,
): Promise<SendSiteResult> => {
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
  if (photo) {
    body.append("photo", photo);
  }

  try {
    const response = await send("/api/admin/sites", { method: "POST", body });

    if (response.status === 201) {
      const created = adminSiteCreatedSchema.safeParse(await response.json());
      return created.success
        ? { ok: true, site: created.data.site }
        : { ok: false, kind: "unavailable" };
    }
    if (response.status === 400) {
      const rejected = adminSiteErrorsSchema.safeParse(await response.json());
      return rejected.success
        ? { ok: false, kind: "fields", errors: rejected.data.errors }
        : { ok: false, kind: "unavailable" };
    }
    if (response.status === 401) {
      return { ok: false, kind: "unauthorized" };
    }
    return { ok: false, kind: "unavailable" };
  } catch {
    return { ok: false, kind: "unavailable" };
  }
};

/** Что сделать с существующим фото площадки при правке (ADR 0011 §1). */
export type SitePhotoChangeInput =
  | { action: "keep" }
  | { action: "remove" }
  | { action: "replace"; file: File };

/** Чем закончилась правка площадки: успех и виды отказов, которые UI поясняет. */
export type EditSiteResult =
  | { ok: true; site: SiteSummary }
  | { ok: false; kind: "fields"; errors: ProposalFieldError[] }
  | { ok: false; kind: "unauthorized" }
  | { ok: false; kind: "not_found" }
  | { ok: false; kind: "unavailable" };

/**
 * Правит площадку администратора: поле `data` — JSON поверх частичной
 * `sitePatchSchema`, замена фото — файлом, удаление — полем `photoAction` (ADR 0011).
 * Правка проверяется той же схемой, а переносимая точка — ещё и границами города:
 * явный брак не уходит в сеть. `send` передаётся параметром — тестам не нужен
 * настоящий fetch.
 */
export const editSite = async (
  id: string,
  patch: SitePatch,
  photo: SitePhotoChangeInput,
  send: typeof fetch = fetch,
): Promise<EditSiteResult> => {
  const checked = sitePatchSchema.safeParse(patch);
  if (!checked.success) {
    return { ok: false, kind: "fields", errors: toProposalFieldErrors(checked.error) };
  }
  // Точка переносится — она обязана остаться в городе пилота, как и при добавлении.
  if (checked.data.location && !isWithinPilotCity(checked.data.location)) {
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
  if (photo.action === "replace") {
    body.append("photo", photo.file);
  }
  if (photo.action === "remove") {
    body.append("photoAction", "remove");
  }

  try {
    const response = await send(`/api/admin/sites/${id}`, { method: "PATCH", body });

    if (response.status === 200) {
      const saved = adminSiteCreatedSchema.safeParse(await response.json());
      return saved.success
        ? { ok: true, site: saved.data.site }
        : { ok: false, kind: "unavailable" };
    }
    if (response.status === 400) {
      const rejected = adminSiteErrorsSchema.safeParse(await response.json());
      return rejected.success
        ? { ok: false, kind: "fields", errors: rejected.data.errors }
        : { ok: false, kind: "unavailable" };
    }
    if (response.status === 401) {
      return { ok: false, kind: "unauthorized" };
    }
    if (response.status === 404) {
      return { ok: false, kind: "not_found" };
    }
    return { ok: false, kind: "unavailable" };
  } catch {
    return { ok: false, kind: "unavailable" };
  }
};

/** Чем закончилось удаление площадки: успех и виды отказов, которые UI поясняет. */
export type RemoveSiteResult =
  | { ok: true }
  | { ok: false; kind: "unauthorized" | "not_found" | "unavailable" };

/**
 * Удаляет площадку: из OSM — отметкой удаления (импорт не вернёт), собственную —
 * целиком с фото (ADR 0011 §3). Ответ 204 без тела. `send` передаётся параметром —
 * тестам не нужен настоящий fetch.
 */
export const removeSite = async (
  id: string,
  send: typeof fetch = fetch,
): Promise<RemoveSiteResult> => {
  try {
    const response = await send(`/api/admin/sites/${id}`, { method: "DELETE" });

    if (response.status === 204) {
      return { ok: true };
    }
    if (response.status === 401) {
      return { ok: false, kind: "unauthorized" };
    }
    if (response.status === 404) {
      return { ok: false, kind: "not_found" };
    }
    return { ok: false, kind: "unavailable" };
  } catch {
    return { ok: false, kind: "unavailable" };
  }
};
