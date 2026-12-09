import { getDb, getPhoto, type StoredPhoto } from "@playgrounds/db";
import { photoIdSchema } from "@playgrounds/shared";

import { readAdminCredentials, type AdminCredentials } from "../../../../../lib/admin/env";
import { requireAdmin } from "../../../../../lib/admin/guard";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Фото заявки для администратора: без сессии — 401, успех — WebP без кэширования (ADR 0009). */
const PHOTO_HEADERS = {
  "Content-Type": "image/webp",
  "Cache-Control": "no-store",
};

const ERROR_HEADERS = {
  "Cache-Control": "no-store",
};

/** Читатель фото: внедряется в тестах, в приложении — запрос из packages/db. */
export type AdminPhotoFinder = (id: string) => Promise<StoredPhoto | null>;

export type AdminPhotoDependencies = {
  credentials: () => AdminCredentials | null;
  finder: AdminPhotoFinder;
};

const defaultDependencies: AdminPhotoDependencies = {
  credentials: readAdminCredentials,
  finder: (id) => getPhoto(getDb(), id),
};

/**
 * Непроверенное фото заявки: публичный `/api/photos/{id}` его не отдаёт, администратор
 * видит снимок до решения через этот маршрут (ADR 0009). `no-store`, а не долгий кэш:
 * снимок пользователя не должен оседать в общих кэшах, трафик одного админа мал.
 */
export async function handleAdminPhotoGet(
  request: Request,
  id: string,
  deps: AdminPhotoDependencies = defaultDependencies,
): Promise<Response> {
  const admin = await requireAdmin(request, { credentials: deps.credentials });
  if (admin instanceof Response) {
    return admin;
  }

  const parsed = photoIdSchema.safeParse(id);
  if (!parsed.success) {
    return Response.json({ error: "invalid_request" }, { status: 400, headers: ERROR_HEADERS });
  }

  let photo: StoredPhoto | null;
  try {
    photo = await deps.finder(parsed.data);
  } catch {
    // В тексте ошибки может быть адрес базы — наружу отдаём только код.
    return Response.json({ error: "database_unavailable" }, { status: 503, headers: ERROR_HEADERS });
  }

  if (photo === null) {
    return Response.json({ error: "photo_not_found" }, { status: 404, headers: ERROR_HEADERS });
  }

  return new Response(new Uint8Array(photo.data), { status: 200, headers: PHOTO_HEADERS });
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await context.params;
  return handleAdminPhotoGet(request, id);
}
