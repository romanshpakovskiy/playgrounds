import { readAdminCredentials, type AdminCredentials } from "./env";
import { readSessionCookie, verifySessionToken } from "./session";

/** Проверенный администратор: email из подписанной cookie и env. */
export type AdminIdentity = {
  email: string;
};

export type AdminGuardDependencies = {
  credentials?: (() => AdminCredentials | null) | undefined;
  now?: (() => number) | undefined;
};

const JSON_HEADERS = {
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
};

const unauthorized = (): Response =>
  new Response(JSON.stringify({ error: "unauthorized" }), {
    status: 401,
    headers: JSON_HEADERS,
  });

/**
 * Guard для каждого защищённого `/api/admin/*`: валидная cookie и настроенный админ.
 * Возвращает email либо готовый 401 JSON. Вызывается прямо в route handler, без middleware.
 */
export const requireAdmin = async (
  request: Request,
  deps: AdminGuardDependencies = {},
): Promise<AdminIdentity | Response> => {
  const credentials = (deps.credentials ?? readAdminCredentials)();
  if (credentials === null) {
    return unauthorized();
  }

  const token = readSessionCookie(request);
  if (token === null) {
    return unauthorized();
  }

  const email = verifySessionToken(token, credentials.passwordHash, {
    now: deps.now?.(),
    expectedEmail: credentials.email,
  });
  return email === null ? unauthorized() : { email };
};

/** Обёртка для route handler: при отсутствии сессии handler не вызывается. */
export const withAdmin = (
  handler: (request: Request, admin: AdminIdentity) => Promise<Response>,
  deps: AdminGuardDependencies = {},
): ((request: Request) => Promise<Response>) => {
  return async (request) => {
    const admin = await requireAdmin(request, deps);
    if (admin instanceof Response) {
      return admin;
    }
    return handler(request, admin);
  };
};
