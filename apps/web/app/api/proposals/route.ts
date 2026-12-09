import { createProposal, getDb } from "@playgrounds/db";
import type { PhotoContent } from "@playgrounds/db";
import { processPhoto } from "@playgrounds/images";
import {
  isWithinPilotCity,
  PROPOSAL_RULES,
  type ProposalFieldError,
  type SiteInput,
} from "@playgrounds/shared";
import { randomUUID } from "node:crypto";

import {
  createProposalRateLimiter,
  type ProposalRateLimiter,
  type ProposalRateLimitResult,
} from "../../../lib/proposals/rateLimit";
import {
  MAX_SITE_FORM_BYTES,
  notASiteForm,
  outsidePilotCity,
  parseSiteInput,
  readSitePhoto,
  siteFormTooLarge,
  type PhotoProcessor,
} from "../../../lib/siteForm";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const JSON_HEADERS = { "Content-Type": "application/json" };

export type { PhotoProcessor };
export type ProposalSaver = (
  input: SiteInput,
  photo: PhotoContent | null,
) => Promise<{ id: string }>;
/** Идентификатор «успешной» заявки: настоящим даёт база, поддельным — генератор. */
export type ProposalIdGenerator = () => string;

export type ProposalRouteDependencies = {
  processor: PhotoProcessor;
  saver: ProposalSaver;
  /** Durable-лимит заявок с одного адреса (ADR 0008). */
  limiter: ProposalRateLimiter;
  newId: ProposalIdGenerator;
};

const defaultDependencies: ProposalRouteDependencies = {
  processor: (bytes) => processPhoto(bytes),
  saver: (input, photo) => createProposal(getDb(), input, photo),
  limiter: createProposalRateLimiter(),
  newId: randomUUID,
};

const reject = (errors: ProposalFieldError[]): Response =>
  new Response(JSON.stringify({ error: "invalid_proposal", errors }), {
    status: 400,
    headers: JSON_HEADERS,
  });

/**
 * Простые скрипты выдают себя ловушкой или скоростью (ADR 0008): скрытое поле `website`
 * заполнено, времени `elapsedMs` нет, или с открытия формы прошло меньше трёх секунд.
 * Время считается от открытия формы, а не от прихода запроса, поэтому медленная сеть
 * ложных отказов не даёт.
 */
const looksAutomated = (form: FormData): boolean => {
  const honeypot = form.get(PROPOSAL_RULES.honeypotField);
  if (typeof honeypot === "string" && honeypot.trim().length > 0) {
    return true;
  }
  const elapsed = form.get(PROPOSAL_RULES.elapsedField);
  const milliseconds = typeof elapsed === "string" ? Number(elapsed) : Number.NaN;
  return !Number.isFinite(milliseconds) || milliseconds < PROPOSAL_RULES.minFillMs;
};

const limitResponse = (result: Extract<ProposalRateLimitResult, { status: "limited" }>): Response =>
  Response.json(
    { error: "proposal_limit_exceeded" },
    {
      status: 429,
      headers: { ...JSON_HEADERS, "Retry-After": String(result.retryAfterSeconds) },
    },
  );

/**
 * Заявка посетителя на новую площадку: `multipart/form-data` с полем `data` (JSON),
 * служебными полями антибота и необязательным файлом `photo`. Порядок защиты (ADR 0008):
 * объём → форма → схема → антибот → границы города → лимит → фото → сохранение.
 * Отказ по данным — 400 с перечнем ошибок полей; от антибота ответ неотличим от успеха.
 */
export async function handleProposalPost(
  request: Request,
  deps: ProposalRouteDependencies = defaultDependencies,
): Promise<Response> {
  // Проверка по объявленному объёму: слишком большой запрос не читается вовсе.
  const declaredLength = Number(request.headers.get("content-length") ?? Number.NaN);
  if (declaredLength > MAX_SITE_FORM_BYTES) {
    return reject([siteFormTooLarge]);
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return reject([notASiteForm]);
  }

  const data = parseSiteInput(form.get("data"));
  if (!data.ok) {
    return reject(data.errors);
  }

  if (looksAutomated(form)) {
    // Ответ совпадает с успехом: бот не узнаёт, что его отклонили. Ни фото, ни лимитера,
    // ни записи — дорогая работа для спама не делается, в логи ничего не пишется.
    return Response.json({ id: deps.newId() }, { status: 201, headers: JSON_HEADERS });
  }

  if (!isWithinPilotCity(data.input.location)) {
    return reject([outsidePilotCity]);
  }

  const limit = await deps.limiter(request);
  if (limit.status === "unavailable") {
    // Секрет не задан или база недоступна: форма закрыта, а не открыта настежь.
    return Response.json({ error: "proposal_rate_limit_unavailable" }, { status: 503, headers: JSON_HEADERS });
  }
  if (limit.status === "limited") {
    return limitResponse(limit);
  }

  const photoResult = await readSitePhoto(form, deps.processor);
  if (!photoResult.ok) {
    if (photoResult.failure.kind === "field") {
      return reject([photoResult.failure.error]);
    }
    return Response.json({ error: "internal_error" }, { status: 500, headers: JSON_HEADERS });
  }

  try {
    const { id } = await deps.saver(data.input, photoResult.photo);
    return Response.json({ id }, { status: 201, headers: JSON_HEADERS });
  } catch {
    // В тексте ошибки может быть адрес базы — наружу отдаём только код.
    return Response.json({ error: "database_unavailable" }, { status: 503, headers: JSON_HEADERS });
  }
}

export async function POST(request: Request): Promise<Response> {
  return handleProposalPost(request);
}
