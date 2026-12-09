import { deleteSite, getDb, updateSite } from "@playgrounds/db";
import type { SitePhotoChange } from "@playgrounds/db";
import { processPhoto } from "@playgrounds/images";
import {
  isWithinPilotCity,
  siteIdSchema,
  type SitePatch,
  type SiteSummary,
} from "@playgrounds/shared";

import { readAdminCredentials, type AdminCredentials } from "../../../../../lib/admin/env";
import { requireAdmin } from "../../../../../lib/admin/guard";
import { assertSameOrigin } from "../../../../../lib/admin/origin";
import {
  MAX_SITE_FORM_BYTES,
  outsidePilotCity,
  parseSitePatch,
  readSitePhotoChange,
  siteFormTooLarge,
  type PhotoProcessor,
} from "../../../../../lib/siteForm";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const JSON_HEADERS = {
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
};

const json = (body: unknown, status: number): Response =>
  new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });

/** Правщик площадки: внедряется в тестах, в приложении — запрос из packages/db. */
export type AdminSiteUpdater = (
  id: string,
  patch: SitePatch,
  photo: SitePhotoChange,
) => Promise<SiteSummary | null>;

/** Удалитель площадки: внедряется в тестах, в приложении — запрос из packages/db. */
export type AdminSiteDeleter = (id: string) => Promise<boolean>;

export type AdminSiteMutationDependencies = {
  credentials: () => AdminCredentials | null;
  processor: PhotoProcessor;
  updater: AdminSiteUpdater;
  deleter: AdminSiteDeleter;
};

const defaultDependencies: AdminSiteMutationDependencies = {
  credentials: readAdminCredentials,
  processor: (bytes) => processPhoto(bytes),
  // Замки и edited_at — дело updateSite; ветка «мягкое или жёсткое удаление» — deleteSite.
  updater: (id, patch, photo) => updateSite(getDb(), id, patch, photo),
  deleter: (id) => deleteSite(getDb(), id),
};

/**
 * Правка площадки администратором (спецификация 0004, ADR 0011): `multipart/form-data`
 * с полем `data` (JSON поверх частичной `sitePatchSchema`), необязательным файлом
 * `photo` (замена) и необязательным `photoAction` (remove; keep — ничего не слать).
 * Порядок защиты: Origin → сессия → объём → форма → схема → границы города при
 * переносе точки → фото → сохранение. Отказ по данным — 400 `invalid_site` с
 * ошибками полей; отсутствующая или удалённая площадка — 404; 409 нет: повторная
 * правка просто пишет новое состояние.
 */
export async function handleAdminSitePatch(
  request: Request,
  id: string,
  deps: AdminSiteMutationDependencies = defaultDependencies,
): Promise<Response> {
  const originError = assertSameOrigin(request);
  if (originError !== null) {
    return originError;
  }

  const admin = await requireAdmin(request, { credentials: deps.credentials });
  if (admin instanceof Response) {
    return admin;
  }

  if (!siteIdSchema.safeParse(id).success) {
    return json({ error: "invalid_request" }, 400);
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

  const data = parseSitePatch(form.get("data"));
  if (!data.ok) {
    return json({ error: "invalid_site", errors: data.errors }, 400);
  }

  // Точка переносится — она обязана остаться в городе пилота: строка площадки живёт
  // с city = minsk, а прямоугольник общий с импортом OSM и картой (ADR 0008 §1).
  if (data.patch.location && !isWithinPilotCity(data.patch.location)) {
    return json({ error: "invalid_site", errors: [outsidePilotCity] }, 400);
  }

  const photoResult = await readSitePhotoChange(form, deps.processor);
  if (!photoResult.ok) {
    if (photoResult.failure.kind === "field") {
      return json({ error: "invalid_site", errors: [photoResult.failure.error] }, 400);
    }
    if (photoResult.failure.kind === "internal") {
      // В тексте ошибки может быть путь на сервере — наружу отдаём только код.
      return json({ error: "internal_error" }, 500);
    }
    // photoAction не из списка или файл вместе с ним — противоречивый запрос.
    return json({ error: "invalid_request" }, 400);
  }

  try {
    const site = await deps.updater(id, data.patch, photoResult.change);
    if (site === null) {
      return json({ error: "site_not_found" }, 404);
    }
    return json({ site }, 200);
  } catch {
    // В тексте ошибки может быть адрес базы — наружу отдаём только код.
    return json({ error: "database_unavailable" }, 503);
  }
}

/**
 * Удаление площадки (спецификация 0004, ADR 0011): площадка из OSM получает отметку
 * `deleted_at` — повторный импорт её не вернёт, пока объект есть в OSM; собственная
 * удаляется целиком вместе с фото. Ответ 204 без тела, как выход из сессии;
 * отсутствующая или уже удалённая — 404.
 */
export async function handleAdminSiteDelete(
  request: Request,
  id: string,
  deps: AdminSiteMutationDependencies = defaultDependencies,
): Promise<Response> {
  const originError = assertSameOrigin(request);
  if (originError !== null) {
    return originError;
  }

  const admin = await requireAdmin(request, { credentials: deps.credentials });
  if (admin instanceof Response) {
    return admin;
  }

  if (!siteIdSchema.safeParse(id).success) {
    return json({ error: "invalid_request" }, 400);
  }

  try {
    const removed = await deps.deleter(id);
    return removed
      ? new Response(null, { status: 204, headers: JSON_HEADERS })
      : json({ error: "site_not_found" }, 404);
  } catch {
    // В тексте ошибки может быть адрес базы — наружу отдаём только код.
    return json({ error: "database_unavailable" }, 503);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await context.params;
  return handleAdminSitePatch(request, id);
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await context.params;
  return handleAdminSiteDelete(request, id);
}
