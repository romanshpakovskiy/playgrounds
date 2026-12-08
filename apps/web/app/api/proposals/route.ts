import { createProposal, getDb } from "@playgrounds/db";
import type { PhotoContent } from "@playgrounds/db";
import { PhotoError, processPhoto, type ProcessedPhoto } from "@playgrounds/images";
import {
  SITE_LIMITS,
  siteInputSchema,
  toProposalFieldErrors,
  type ProposalFieldError,
  type SiteInput,
} from "@playgrounds/shared";

export const dynamic = "force-dynamic";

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

export type PhotoProcessor = (bytes: Uint8Array) => Promise<ProcessedPhoto>;
export type ProposalSaver = (
  input: SiteInput,
  photo: PhotoContent | null,
) => Promise<{ id: string }>;
/** Допуск перед сохранением: false — заявка не принимается (429). */
export type ProposalGuard = (request: Request) => Promise<boolean>;

export type ProposalRouteDependencies = {
  processor: PhotoProcessor;
  saver: ProposalSaver;
  guard: ProposalGuard;
};

const defaultDependencies: ProposalRouteDependencies = {
  processor: (bytes) => processPhoto(bytes),
  saver: (input, photo) => createProposal(getDb(), input, photo),
  // Лимит заявок с одного адреса появится в TASK-43; сейчас принимается каждая заявка.
  guard: async () => true,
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
 * Заявка посетителя на новую площадку: `multipart/form-data` с полем `data` (JSON) и
 * необязательным файлом `photo`. Фото перекодируется до сохранения, заявка и фото
 * записываются одной транзакцией. Отказ по данным — 400 с перечнем ошибок полей.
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

  if (!(await deps.guard(request))) {
    return Response.json({ error: "proposal_limit_exceeded" }, { status: 429, headers: JSON_HEADERS });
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
