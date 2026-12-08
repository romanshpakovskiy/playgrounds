import { findSiteById, getDb } from "@playgrounds/db";
import { siteIdSchema, type SiteSummary } from "@playgrounds/shared";

export const dynamic = "force-dynamic";

export type SiteFinder = (id: string) => Promise<SiteSummary | null>;

const defaultFinder: SiteFinder = (id) => findSiteById(getDb(), id);

/**
 * Карточка одной площадки по uuid. Идентификатор другого формата до базы не доходит.
 * Удалённая и неизвестная площадки отвечают одинаково: узнать, была ли такая запись, нельзя.
 */
export async function handleSiteGet(
  id: string,
  finder: SiteFinder = defaultFinder,
): Promise<Response> {
  const result = siteIdSchema.safeParse(id);

  if (!result.success) {
    return Response.json({ error: result.error.issues }, { status: 400 });
  }

  let site: SiteSummary | null;
  try {
    site = await finder(result.data);
  } catch {
    // В тексте ошибки может быть адрес базы — наружу отдаём только код.
    return Response.json({ error: "database_unavailable" }, { status: 503 });
  }

  return site
    ? Response.json({ site }, { status: 200 })
    : Response.json({ error: "site_not_found" }, { status: 404 });
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await context.params;
  return handleSiteGet(id);
}
