import { findSitesInBoundingBox, getDb } from "@playgrounds/db";
import {
  bboxQuerySchema,
  type BboxQuery,
  type SiteSummary,
} from "@playgrounds/shared";

export const dynamic = "force-dynamic";

export type BboxSiteFinder = (query: BboxQuery) => Promise<SiteSummary[]>;

const defaultFinder: BboxSiteFinder = (query) =>
  findSitesInBoundingBox(getDb(), query);

export async function handleSitesWithinGet(
  request: Request,
  finder: BboxSiteFinder = defaultFinder,
): Promise<Response> {
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const result = bboxQuerySchema.safeParse(params);

  if (!result.success) {
    return new Response(JSON.stringify({ error: result.error.issues }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  let sites: SiteSummary[];
  try {
    sites = await finder(result.data);
  } catch {
    // В тексте ошибки может быть адрес базы — наружу отдаём только код.
    return Response.json({ error: "database_unavailable" }, { status: 503 });
  }
  return new Response(JSON.stringify({ sites }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

export async function GET(request: Request): Promise<Response> {
  return handleSitesWithinGet(request, defaultFinder);
}
