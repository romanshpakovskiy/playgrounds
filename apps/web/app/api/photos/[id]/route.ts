import { getDb, getPublishedPhoto } from "@playgrounds/db";
import type { StoredPhoto } from "@playgrounds/db";
import { photoIdSchema } from "@playgrounds/shared";

export const dynamic = "force-dynamic";

export type PhotoFinder = (id: string) => Promise<StoredPhoto | null>;

const defaultFinder: PhotoFinder = (id) => getPublishedPhoto(getDb(), id);

/** Фото не меняется, пока существует: браузер и посредники могут держать его год (ADR 0006). */
const PHOTO_HEADERS = {
  "Content-Type": "image/webp",
  "Cache-Control": "public, max-age=31536000, immutable",
};

const ERROR_HEADERS = {
  "Cache-Control": "no-store",
};

/**
 * Фото площадки по uuid — только то, что прикреплено к видимой площадке. Непроверенные
 * заявки и удалённые площадки публично не отдаются.
 */
export async function handlePhotoGet(
  id: string,
  finder: PhotoFinder = defaultFinder,
): Promise<Response> {
  const result = photoIdSchema.safeParse(id);

  if (!result.success) {
    return Response.json({ error: result.error.issues }, { status: 400, headers: ERROR_HEADERS });
  }

  let photo: StoredPhoto | null;
  try {
    photo = await finder(result.data);
  } catch {
    // В тексте ошибки может быть адрес базы — наружу отдаём только код.
    return Response.json({ error: "database_unavailable" }, { status: 503, headers: ERROR_HEADERS });
  }

  if (!photo) {
    return Response.json({ error: "photo_not_found" }, { status: 404, headers: ERROR_HEADERS });
  }

  return new Response(new Uint8Array(photo.data), { status: 200, headers: PHOTO_HEADERS });
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await context.params;
  return handlePhotoGet(id);
}
