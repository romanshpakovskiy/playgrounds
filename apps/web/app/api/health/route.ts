import { checkDatabaseHealth, getDb } from "@playgrounds/db";

import { version } from "../../../package.json";

export const dynamic = "force-dynamic";

export type HealthCheck = () => Promise<void>;

const checkDatabase: HealthCheck = () => checkDatabaseHealth(getDb());

const HEADERS = { "Cache-Control": "no-store" };

/**
 * Статус сервиса для мониторинга: отдельный короткий запрос к базе. В ответе только
 * агрегированный статус и версия приложения — без адреса базы, текста ошибки и координат.
 */
export async function handleHealthGet(check: HealthCheck = checkDatabase): Promise<Response> {
  try {
    await check();
    return Response.json({ status: "ok", version }, { status: 200, headers: HEADERS });
  } catch {
    return Response.json({ status: "error" }, { status: 503, headers: HEADERS });
  }
}

export async function GET(): Promise<Response> {
  return handleHealthGet();
}
