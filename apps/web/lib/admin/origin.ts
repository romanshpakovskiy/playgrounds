/**
 * CSRF-защита админского API: изменяющие запросы принимаются только со своего Origin.
 * Next.js middleware не используется — helper вызывается прямо в route handler (ADR 0007).
 */

const firstValue = (header: string | null): string | null => {
  if (header === null) {
    return null;
  }
  const value = header.split(",")[0]?.trim();
  return value !== undefined && value.length > 0 ? value : null;
};

/** Origin должен совпасть по хосту с x-forwarded-host (первое значение) или host. */
export const isSameOrigin = (request: Request): boolean => {
  const origin = request.headers.get("origin");
  if (origin === null || origin.length === 0 || origin === "null") {
    return false;
  }

  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    return false;
  }
  // Origin — это схема и хост, без пути, query и fragment.
  if (url.pathname !== "/" || url.search.length > 0 || url.hash.length > 0) {
    return false;
  }

  const host =
    firstValue(request.headers.get("x-forwarded-host")) ?? firstValue(request.headers.get("host"));
  if (host === null || url.host.toLowerCase() !== host.toLowerCase()) {
    return false;
  }

  const proto = firstValue(request.headers.get("x-forwarded-proto"));
  if (proto !== null && url.protocol !== `${proto.toLowerCase()}:`) {
    return false;
  }

  return true;
};

const JSON_HEADERS = {
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
};

/** null — Origin свой; иначе готовый ответ 403 для route handler. */
export const assertSameOrigin = (request: Request): Response | null => {
  if (isSameOrigin(request)) {
    return null;
  }
  return new Response(JSON.stringify({ error: "forbidden_origin" }), {
    status: 403,
    headers: JSON_HEADERS,
  });
};
