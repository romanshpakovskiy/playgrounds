import { findNearbySites, getDb } from "@playgrounds/db";
import { nearbyQuerySchema, type NearbyQuery, type Site } from "@playgrounds/shared";

export const dynamic = "force-dynamic";

export type SiteFinder = (query: NearbyQuery) => Promise<Site[]>;

const defaultFinder: SiteFinder = (query) => findNearbySites(getDb(), query);

export async function handleSitesGet(
  request: Request,
  finder: SiteFinder = defaultFinder,
): Promise<Response> {
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const result = nearbyQuerySchema.safeParse(params);

  if (!result.success) {
    return new Response(JSON.stringify({ error: result.error.issues }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  let sites: Site[];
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
  return handleSitesGet(request, defaultFinder);
}
