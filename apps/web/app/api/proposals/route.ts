import { createProposal, getDb } from "@playgrounds/db";
import type { PhotoContent } from "@playgrounds/db";
import { PhotoError, processPhoto, type ProcessedPhoto } from "@playgrounds/images";
import {
  isWithinPilotCity,
  PROPOSAL_RULES,
  SITE_LIMITS,
  siteInputSchema,
  toProposalFieldErrors,
  type ProposalFieldError,
  type SiteInput,
} from "@playgrounds/shared";
import { randomUUID } from "node:crypto";

import {
  createProposalRateLimiter,
  type ProposalRateLimiter,
  type ProposalRateLimitResult,
} from "../../../lib/proposals/rateLimit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Больше этого объёма запрос не читается: в форме нет ничего крупнее фото. Само ограничение
 * в 8 МБ пакет изображений проверяет по байтам уже после чтения.
 */
const MAX_REQUEST_BYTES = SITE_LIMITS.photoBytes + 64 * 1024;

const JSON_HEADERS = { "Content-Type": "application/json" };

const TOO_LARGE: ProposalFieldError = {
  field: "photo",
  reason: "photo_too_large",
  message: `The photo must be under ${SITE_LIMITS.photoBytes} bytes.`,
};

const NOT_A_FORM: ProposalFieldError = {
  field: "form",
  reason: "invalid",
  message: "The body must be a multipart form.",
};

const OUTSIDE_CITY: ProposalFieldError = {
  field: "location",
  reason: "outside_city",
  message: "The point is outside the pilot city.",
};

export type PhotoProcessor = (bytes: Uint8Array) => Promise<ProcessedPhoto>;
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

type ParsedData =
  | { ok: true; input: SiteInput }
  | { ok: false; errors: ProposalFieldError[] };

/** Поле `data` — JSON с полями формы; всё проверяется схемой из общего пакета. */
const parseData = (value: FormDataEntryValue | null): ParsedData => {
  const notForm: ParsedData = { ok: false, errors: [NOT_A_FORM] };
  if (typeof value !== "string") {
    return notForm;
  }

  let json: unknown;
  try {
    json = JSON.parse(value);
  } catch {
    return notForm;
  }

  const result = siteInputSchema.safeParse(json);
  if (!result.success) {
    return { ok: false, errors: toProposalFieldErrors(result.error) };
  }
  return { ok: true, input: result.data };
};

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
  if (declaredLength > MAX_REQUEST_BYTES) {
    return reject([TOO_LARGE]);
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return reject([NOT_A_FORM]);
  }

  const data = parseData(form.get("data"));
  if (!data.ok) {
    return reject(data.errors);
  }

  if (looksAutomated(form)) {
    // Ответ совпадает с успехом: бот не узнаёт, что его отклонили. Ни фото, ни лимитера,
    // ни записи — дорогая работа для спама не делается, в логи ничего не пишется.
    return Response.json({ id: deps.newId() }, { status: 201, headers: JSON_HEADERS });
  }

  if (!isWithinPilotCity(data.input.location)) {
    return reject([OUTSIDE_CITY]);
  }

  const limit = await deps.limiter(request);
  if (limit.status === "unavailable") {
    // Секрет не задан или база недоступна: форма закрыта, а не открыта настежь.
    return Response.json({ error: "proposal_rate_limit_unavailable" }, { status: 503, headers: JSON_HEADERS });
  }
  if (limit.status === "limited") {
    return limitResponse(limit);
  }

  let photo: PhotoContent | null = null;
  const entry = form.get("photo");
  if (entry !== null) {
    // Поле с именем файла вместо самого файла — не изображение.
    if (typeof entry === "string") {
      return reject([{ field: "photo", reason: "photo_type", message: "The photo must be an uploaded file." }]);
    }
    if (entry.size > SITE_LIMITS.photoBytes) {
      return reject([TOO_LARGE]);
    }
    try {
      const processed = await deps.processor(new Uint8Array(await entry.arrayBuffer()));
      photo = { data: processed.data, width: processed.width, height: processed.height };
    } catch (error) {
      if (error instanceof PhotoError) {
        return reject([{ field: "photo", reason: error.code, message: error.message }]);
      }
      // В тексте ошибки может быть путь на сервере — наружу отдаём только код.
      return Response.json({ error: "internal_error" }, { status: 500, headers: JSON_HEADERS });
    }
  }

  try {
    const { id } = await deps.saver(data.input, photo);
    return Response.json({ id }, { status: 201, headers: JSON_HEADERS });
  } catch {
    // В тексте ошибки может быть адрес базы — наружу отдаём только код.
    return Response.json({ error: "database_unavailable" }, { status: 503, headers: JSON_HEADERS });
  }
}

export async function POST(request: Request): Promise<Response> {
  return handleProposalPost(request);
}
