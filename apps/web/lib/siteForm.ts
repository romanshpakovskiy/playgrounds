import type { PhotoContent, SitePhotoChange } from "@playgrounds/db";
import { PhotoError, type ProcessedPhoto } from "@playgrounds/images";
import {
  adminSitePhotoActionSchema,
  SITE_LIMITS,
  siteInputSchema,
  sitePatchSchema,
  toProposalFieldErrors,
  type ProposalFieldError,
  type SiteInput,
  type SitePatch,
} from "@playgrounds/shared";

/**
 * Общий разбор multipart-формы площадки: поле `data` (JSON поверх `siteInputSchema`)
 * и необязательный файл `photo`. Этим пользуются и публичные заявки
 * (`POST /api/proposals`), и прямое добавление администратором
 * (`POST /api/admin/sites`, ADR 0010): формат один по спецификации 0004.
 */

/**
 * Больше этого объёма запрос не читается: в форме нет ничего крупнее фото. Само
 * ограничение в 8 МБ пакет изображений проверяет по байтам уже после чтения.
 */
export const MAX_SITE_FORM_BYTES = SITE_LIMITS.photoBytes + 64 * 1024;

export const siteFormTooLarge: ProposalFieldError = {
  field: "photo",
  reason: "photo_too_large",
  message: `The photo must be under ${SITE_LIMITS.photoBytes} bytes.`,
};

export const notASiteForm: ProposalFieldError = {
  field: "form",
  reason: "invalid",
  message: "The body must be a multipart form.",
};

export const outsidePilotCity: ProposalFieldError = {
  field: "location",
  reason: "outside_city",
  message: "The point is outside the pilot city.",
};

/** Обработчик фото: в приложении — `processPhoto` из packages/images, в тестах — двойник. */
export type PhotoProcessor = (bytes: Uint8Array) => Promise<ProcessedPhoto>;

export type ParsedSiteInput =
  | { ok: true; input: SiteInput }
  | { ok: false; errors: ProposalFieldError[] };

/** Поле `data` — JSON с полями формы; всё проверяется схемой из общего пакета. */
export const parseSiteInput = (value: FormDataEntryValue | null): ParsedSiteInput => {
  if (typeof value !== "string") {
    return { ok: false, errors: [notASiteForm] };
  }

  let json: unknown;
  try {
    json = JSON.parse(value);
  } catch {
    return { ok: false, errors: [notASiteForm] };
  }

  const result = siteInputSchema.safeParse(json);
  if (!result.success) {
    return { ok: false, errors: toProposalFieldErrors(result.error) };
  }
  return { ok: true, input: result.data };
};

export type ParsedSitePatch =
  | { ok: true; patch: SitePatch }
  | { ok: false; errors: ProposalFieldError[] };

/**
 * Поле `data` правки площадки — JSON поверх частичной `sitePatchSchema`: правка
 * обязана менять хотя бы одно поле, пустая — отказ по псевдополю `form`
 * (ADR 0011 §1).
 */
export const parseSitePatch = (value: FormDataEntryValue | null): ParsedSitePatch => {
  if (typeof value !== "string") {
    return { ok: false, errors: [notASiteForm] };
  }

  let json: unknown;
  try {
    json = JSON.parse(value);
  } catch {
    return { ok: false, errors: [notASiteForm] };
  }

  const result = sitePatchSchema.safeParse(json);
  if (!result.success) {
    return { ok: false, errors: toProposalFieldErrors(result.error) };
  }
  return { ok: true, patch: result.data };
};

/** Почему фото из формы не принято: ошибка поля или неожиданный сбой обработки. */
export type SitePhotoFailure =
  | { kind: "field"; error: ProposalFieldError }
  | { kind: "internal" };

export type SitePhoto =
  | { ok: true; photo: PhotoContent | null }
  | { ok: false; failure: SitePhotoFailure };

/**
 * Читает необязательное фото формы: проверяет, что пришёл именно файл, и его размер,
 * затем обрабатывает снимок тем же конвейером (ADR 0006). Ответ отказа строит сам
 * маршрут — у публичных заявок и админского маршрута свои коды и заголовки.
 */
export const readSitePhoto = async (
  form: FormData,
  processor: PhotoProcessor,
): Promise<SitePhoto> => {
  const entry = form.get("photo");
  if (entry === null) {
    return { ok: true, photo: null };
  }
  // Поле с именем файла вместо самого файла — не изображение.
  if (typeof entry === "string") {
    return {
      ok: false,
      failure: {
        kind: "field",
        error: {
          field: "photo",
          reason: "photo_type",
          message: "The photo must be an uploaded file.",
        },
      },
    };
  }
  if (entry.size > SITE_LIMITS.photoBytes) {
    return { ok: false, failure: { kind: "field", error: siteFormTooLarge } };
  }
  try {
    const processed = await processor(new Uint8Array(await entry.arrayBuffer()));
    return {
      ok: true,
      photo: { data: processed.data, width: processed.width, height: processed.height },
    };
  } catch (error) {
    if (error instanceof PhotoError) {
      return {
        ok: false,
        failure: {
          kind: "field",
          error: { field: "photo", reason: error.code, message: error.message },
        },
      };
    }
    // В тексте ошибки может быть путь на сервере — наружу отдаётся только код.
    return { ok: false, failure: { kind: "internal" } };
  }
};

/**
 * Почему существующее фото площадки не удалось изменить: ошибка поля при замене,
 * неожиданный сбой обработки, негодное значение `photoAction` или противоречие —
 * файл вместе с явным действием (ADR 0011 §1). Последние два — не поля формы:
 * маршрут отказывает с `invalid_request`.
 */
export type SitePhotoChangeFailure =
  | { kind: "field"; error: ProposalFieldError }
  | { kind: "internal" }
  | { kind: "invalid_action" }
  | { kind: "conflict" };

export type SitePhotoChangeRead =
  | { ok: true; change: SitePhotoChange }
  | { ok: false; failure: SitePhotoChangeFailure };

/**
 * Читает из multipart-формы правки, что сделать с существующим фото площадки:
 * нет ни файла, ни `photoAction` — оставить; `photoAction=remove` — убрать;
 * файл `photo` — заменить. Файл вместе с `photoAction` — противоречие, а
 * «replace» значением поля не передаётся: замену означает сам файл.
 */
export const readSitePhotoChange = async (
  form: FormData,
  processor: PhotoProcessor,
): Promise<SitePhotoChangeRead> => {
  const action = form.get("photoAction");
  const entry = form.get("photo");

  if (entry !== null && action !== null) {
    return { ok: false, failure: { kind: "conflict" } };
  }

  if (action !== null) {
    const parsed = adminSitePhotoActionSchema.safeParse(
      typeof action === "string" ? action : Number.NaN,
    );
    if (!parsed.success) {
      return { ok: false, failure: { kind: "invalid_action" } };
    }
    return parsed.data === "remove"
      ? { ok: true, change: { action: "remove" } }
      : { ok: true, change: { action: "keep" } };
  }

  if (entry === null) {
    return { ok: true, change: { action: "keep" } };
  }

  // Замена — тот же разбор файла, что и у новой площадки: одна проверка на оба маршрута.
  const read = await readSitePhoto(form, processor);
  if (!read.ok) {
    return read;
  }
  // Поле photo в форме есть, значит readSitePhoto вернул обработанное фото, не null.
  return read.photo === null
    ? { ok: true, change: { action: "keep" } }
    : { ok: true, change: { action: "replace", photo: read.photo } };
};
