import { createOwnSite, getDb } from "@playgrounds/db";
import type { PhotoContent } from "@playgrounds/db";
import { processPhoto } from "@playgrounds/images";
import {
  CITIES,
  isWithinPilotCity,
  type SiteInput,
  type SiteSummary,
} from "@playgrounds/shared";

import { readAdminCredentials, type AdminCredentials } from "../../../../lib/admin/env";
import { requireAdmin } from "../../../../lib/admin/guard";
import { assertSameOrigin } from "../../../../lib/admin/origin";
import {
  MAX_SITE_FORM_BYTES,
  outsidePilotCity,
  parseSiteInput,
  readSitePhoto,
  siteFormTooLarge,
  type PhotoProcessor,
} from "../../../../lib/siteForm";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const JSON_HEADERS = {
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
};

const json = (body: unknown, status: number): Response =>
  new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });

/** Создатель площадки: внедряется в тестах, в приложении — запрос из packages/db. */
export type AdminSiteSaver = (
  input: SiteInput,
  photo: PhotoContent | null,
) => Promise<SiteSummary>;

export type AdminSiteDependencies = {
  credentials: () => AdminCredentials | null;
  processor: PhotoProcessor;
  saver: AdminSiteSaver;
};

const defaultDependencies: AdminSiteDependencies = {
  credentials: readAdminCredentials,
  processor: (bytes) => processPhoto(bytes),
  // Город пилота: площадка создаётся сразу опубликованной, но только в его пределах.
  saver: (input, photo) => createOwnSite(getDb(), input, { city: CITIES.minsk.slug, photo }),
};

/**
 * Прямое добавление площадки администратором (спецификация 0004, ADR 0010):
 * `multipart/form-data` с полем `data` (JSON поверх `siteInputSchema`) и необязательным
 * файлом `photo` — тот же формат, что у заявки. Площадка публикуется сразу, без записи
 * заявки. Порядок защиты (ADR 0007/0010): Origin → сессия → объём → форма → схема →
 * границы города → фото → сохранение. Антибот и лимит публичной формы не применяются:
 * отправитель уже аутентифицирован, CSRF закрыт Origin. Отказ по данным — 400
 * `invalid_site` с перечнем ошибок полей (та же структура, что у заявок); ответы
 * не кэшируются, наружу уходят только коды.
 */
export async function handleAdminSitePost(
  request: Request,
  deps: AdminSiteDependencies = defaultDependencies,
): Promise<Response> {
  const originError = assertSameOrigin(request);
  if (originError !== null) {
    return originError;
  }

  const admin = await requireAdmin(request, { credentials: deps.credentials });
  if (admin instanceof Response) {
    return admin;
  }

  // Проверка по объявленному объёму: слишком большой запрос не читается вовсе.
  const declaredLength = Number(request.headers.get("content-length") ?? Number.NaN);
  if (declaredLength > MAX_SITE_FORM_BYTES) {
    return json({ error: "invalid_site", errors: [siteFormTooLarge] }, 400);
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return json({ error: "invalid_request" }, 400);
  }

  const data = parseSiteInput(form.get("data"));
  if (!data.ok) {
    return json({ error: "invalid_site", errors: data.errors }, 400);
  }

  // Границы города пилота — свойство данных, а не антибот: строка площадки получает
  // city = minsk, и прямоугольник общий с импортом OSM и картой (ADR 0008 §1).
  if (!isWithinPilotCity(data.input.location)) {
    return json({ error: "invalid_site", errors: [outsidePilotCity] }, 400);
  }

  const photoResult = await readSitePhoto(form, deps.processor);
  if (!photoResult.ok) {
    if (photoResult.failure.kind === "field") {
      return json({ error: "invalid_site", errors: [photoResult.failure.error] }, 400);
    }
    // В тексте ошибки может быть путь на сервере — наружу отдаём только код.
    return json({ error: "internal_error" }, 500);
  }

  try {
    const site = await deps.saver(data.input, photoResult.photo);
    return json({ site }, 201);
  } catch {
    // В тексте ошибки может быть адрес базы — наружу отдаём только код.
    return json({ error: "database_unavailable" }, 503);
  }
}

export async function POST(request: Request): Promise<Response> {
  return handleAdminSitePost(request);
}
