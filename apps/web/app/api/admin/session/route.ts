import { ADMIN_LOGIN_LIMIT, adminLoginSchema, type AdminAuthError } from "@playgrounds/shared";

import { readAdminCredentials, normalizeEmail, type AdminCredentials } from "../../../../lib/admin/env";
import { assertSameOrigin } from "../../../../lib/admin/origin";
import { verifyPassword as verifyPasswordHash } from "../../../../lib/admin/password";
import {
  createLoginRateLimiter,
  loginKey,
  type LoginRateLimiter,
} from "../../../../lib/admin/rateLimit";
import {
  createSessionToken,
  readSessionCookie,
  secureCookiesByDefault,
  serializeClearSessionCookie,
  serializeSessionCookie,
  verifySessionToken,
} from "../../../../lib/admin/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const JSON_HEADERS = {
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
};

const json = (body: unknown, status: number, headers: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...JSON_HEADERS, ...headers },
  });

const unauthorized = (): Response => json({ error: "unauthorized" }, 401);

export type AdminSessionDependencies = {
  credentials: () => AdminCredentials | null;
  now: () => number;
  verifyPassword: (password: string, encoded: string) => Promise<boolean>;
  limiter: LoginRateLimiter;
  secureCookies: boolean;
};

const defaultDependencies: AdminSessionDependencies = {
  credentials: readAdminCredentials,
  now: Date.now,
  verifyPassword: verifyPasswordHash,
  limiter: createLoginRateLimiter(ADMIN_LOGIN_LIMIT),
  secureCookies: secureCookiesByDefault(),
};

/** Отказ схемы: поле email/password получает свой код, всё остальное — invalid_request. */
const schemaError = (issues: readonly { path: readonly PropertyKey[] }[]): AdminAuthError => {
  const fields = issues.map((issue) => issue.path[0]);
  if (fields.includes("email")) {
    return "invalid_email";
  }
  if (fields.includes("password")) {
    return "invalid_password";
  }
  return "invalid_request";
};

/**
 * Вход администратора: Origin → JSON → схема → наличие env → лимит → scrypt.
 * При несовпадении email scrypt всё равно выполняется, чтобы время ответа не выдавало,
 * существует ли такой администратор. Ошибки наружу отдаются только кодом.
 */
export async function handleAdminSessionPost(
  request: Request,
  deps: AdminSessionDependencies = defaultDependencies,
): Promise<Response> {
  const originError = assertSameOrigin(request);
  if (originError !== null) {
    return originError;
  }

  try {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return json({ error: "invalid_request" }, 400);
    }

    const parsed = adminLoginSchema.safeParse(body);
    if (!parsed.success) {
      return json({ error: schemaError(parsed.error.issues) }, 400);
    }

    const credentials = deps.credentials();
    if (credentials === null) {
      return json({ error: "admin_login_disabled" }, 503);
    }

    const key = loginKey(request, credentials.passwordHash);
    const decision = deps.limiter.check(key);
    if (!decision.allowed) {
      return json({ error: "too_many_attempts" }, 429, {
        "Retry-After": String(decision.retryAfterSeconds),
      });
    }

    let passwordOk: boolean;
    try {
      passwordOk = await deps.verifyPassword(parsed.data.password, credentials.passwordHash);
    } catch {
      return json({ error: "internal_error" }, 500);
    }
    const emailOk = normalizeEmail(parsed.data.email) === normalizeEmail(credentials.email);
    if (!emailOk || !passwordOk) {
      deps.limiter.registerFailure(key);
      return json({ error: "invalid_credentials" }, 401);
    }

    deps.limiter.reset(key);
    const token = createSessionToken(credentials.email, credentials.passwordHash, {
      now: deps.now(),
    });
    return json(
      { email: credentials.email },
      200,
      { "Set-Cookie": serializeSessionCookie(token, { secure: deps.secureCookies }) },
    );
  } catch {
    // В тексте ошибки могут оказаться путь или секрет — наружу отдаём только код.
    return json({ error: "internal_error" }, 500);
  }
}

/** Текущий email по валидной cookie; без cookie, с истёкшей или подделанной — 401. */
export async function handleAdminSessionGet(
  request: Request,
  deps: AdminSessionDependencies = defaultDependencies,
): Promise<Response> {
  try {
    const credentials = deps.credentials();
    if (credentials === null) {
      return unauthorized();
    }
    const token = readSessionCookie(request);
    if (token === null) {
      return unauthorized();
    }
    const email = verifySessionToken(token, credentials.passwordHash, {
      now: deps.now(),
      expectedEmail: credentials.email,
    });
    return email === null ? unauthorized() : json({ email }, 200);
  } catch {
    return json({ error: "internal_error" }, 500);
  }
}

/** Выход идемпотентен: cookie удаляется всегда, даже если сессии уже нет. */
export async function handleAdminSessionDelete(
  request: Request,
  deps: AdminSessionDependencies = defaultDependencies,
): Promise<Response> {
  const originError = assertSameOrigin(request);
  if (originError !== null) {
    return originError;
  }

  try {
    return new Response(null, {
      status: 204,
      headers: {
        "Cache-Control": "no-store",
        "Set-Cookie": serializeClearSessionCookie({ secure: deps.secureCookies }),
      },
    });
  } catch {
    return json({ error: "internal_error" }, 500);
  }
}

export async function POST(request: Request): Promise<Response> {
  return handleAdminSessionPost(request);
}

export async function GET(request: Request): Promise<Response> {
  return handleAdminSessionGet(request);
}

export async function DELETE(request: Request): Promise<Response> {
  return handleAdminSessionDelete(request);
}
