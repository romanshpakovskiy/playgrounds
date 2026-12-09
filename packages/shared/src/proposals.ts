import { z } from "zod";

import { EQUIPMENT_VALUES, equipmentSchema } from "./equipment";
import { coordinateSchema } from "./geo";

/** Откуда площадка: загружена из OpenStreetMap или добавлена в приложении (ADR 0005). */
export const siteSourceSchema = z.enum(["osm", "user"]);
export type SiteSource = z.infer<typeof siteSourceSchema>;

/**
 * Поля площадки из OSM, которые администратор может изменить. Изменённое поле
 * закрывается замком: повторный импорт его не затирает (ADR 0005).
 */
export const lockableSiteFieldSchema = z.enum(["name", "location", "equipment"]);
export type LockableSiteField = z.infer<typeof lockableSiteFieldSchema>;

export const proposalStatusSchema = z.enum(["pending", "approved", "rejected"]);
export type ProposalStatus = z.infer<typeof proposalStatusSchema>;

/**
 * Правила приёма заявок с одного адреса (спецификация 0004, ADR 0008). Константы общие:
 * по ним работают клиент, сервер и тесты, поэтому числа не расходятся.
 */
export const PROPOSAL_RULES = {
  /** Сколько заявок принимается за одно окно с одного адреса. */
  maxPerWindow: 5,
  /** Окно лимита: час от первой заявки. */
  windowMs: 60 * 60 * 1000,
  /** Минимальное время заполнения формы: быстрее заполняет скрипт, а не человек. */
  minFillMs: 3000,
  /** Радиус поиска возможного дубля вокруг точки. */
  duplicateRadiusMeters: 50,
  /** Скрытое поле-ловушка: человек его не видит и не заполняет. */
  honeypotField: "website",
  /** Время заполнения формы в миллисекундах, как его присылает клиент. */
  elapsedField: "elapsedMs",
} as const;

/** Ограничения ввода из спецификации 0004. */
export const SITE_LIMITS = {
  name: 120,
  description: 1000,
  address: 200,
  photoBytes: 8 * 1024 * 1024,
} as const;

const uniqueEquipment = z
  .array(equipmentSchema)
  .max(EQUIPMENT_VALUES.length)
  .transform((items) => [...new Set(items)]);

const siteFieldShape = {
  name: z.string().trim().min(1).max(SITE_LIMITS.name),
  description: z.string().trim().max(SITE_LIMITS.description),
  address: z.string().trim().max(SITE_LIMITS.address).nullable(),
  location: coordinateSchema,
  equipment: uniqueEquipment,
};

/**
 * То, что заполняют в форме площадки: посетитель в «Предложить площадку»,
 * администратор — при добавлении и редактировании. Название и точка обязательны.
 */
export const siteInputSchema = z
  .object({
    name: siteFieldShape.name,
    description: siteFieldShape.description.default(""),
    address: siteFieldShape.address.default(null),
    location: siteFieldShape.location,
    equipment: uniqueEquipment.default([]),
  })
  .strict();
/** Как форму присылают: описание, адрес и снаряды можно опустить. */
export type SiteInput = z.input<typeof siteInputSchema>;
/** Форма после проверки: все поля заполнены, снаряды без повторов. */
export type SiteInputData = z.output<typeof siteInputSchema>;

/**
 * Правка площадки администратором: любое из полей формы, хотя бы одно.
 * Строится из формы без значений по умолчанию: иначе пустая правка «заполняла» бы
 * описание, адрес и снаряды.
 */
export const sitePatchSchema = z
  .object(siteFieldShape)
  .partial()
  .strict()
  .refine((patch) => Object.keys(patch).length > 0, "the patch changes nothing");
export type SitePatch = z.infer<typeof sitePatchSchema>;

/** Поля формы площадки: сервер отказывает по полю, клиент показывает ошибку у этого поля. */
export const proposalFieldSchema = z.enum([
  "form",
  "name",
  "description",
  "address",
  "location",
  "equipment",
  "photo",
]);
export type ProposalField = z.infer<typeof proposalFieldSchema>;

/**
 * Причина отказа по полю — устойчивый код: текст к нему клиент берёт из i18n.
 * `invalid` — данные не разобрались или не относятся ни к одному полю.
 */
export const proposalFieldReasonSchema = z.enum([
  "invalid",
  "required",
  "too_long",
  "unknown_value",
  "invalid_value",
  "outside_city",
  "photo_too_large",
  "photo_type",
  "photo_broken",
]);
export type ProposalFieldReason = z.infer<typeof proposalFieldReasonSchema>;

/** Одна ошибка: поле, код причины и пояснение сервера. */
export const proposalFieldErrorSchema = z
  .object({
    field: proposalFieldSchema,
    reason: proposalFieldReasonSchema,
    message: z.string().min(1),
  })
  .strict();
export type ProposalFieldError = z.infer<typeof proposalFieldErrorSchema>;

/** Ответ 400 маршрута POST /api/proposals: что именно не принято. */
export const proposalErrorsSchema = z
  .object({
    error: z.literal("invalid_proposal"),
    errors: z.array(proposalFieldErrorSchema).min(1),
  })
  .strict();

/** Ответ 201: идентификатор созданной заявки. */
export const proposalCreatedSchema = z.object({ id: z.uuid() }).strict();

const fieldOf = (path: readonly PropertyKey[]): ProposalField => {
  const head = path[0];
  return proposalFieldSchema.safeParse(head).success
    ? (head as ProposalField)
    : "form";
};

/** Причина по коду ошибки Zod: у каждого поля свои осмысленные отказы. */
const reasonOf = (field: ProposalField, code: string): ProposalFieldReason => {
  if (field === "name") {
    return code === "too_small" ? "required" : code === "too_big" ? "too_long" : "invalid";
  }
  if (field === "description" || field === "address") {
    return code === "too_big" ? "too_long" : "invalid";
  }
  if (field === "location") {
    // Не число, вне диапазона или не объект — всё равно точка не годится.
    return "invalid_value";
  }
  if (field === "equipment") {
    return code === "invalid_value" ? "unknown_value" : "invalid";
  }
  return "invalid";
};

/**
 * Переводит ошибки проверки `siteInputSchema` в перечень ошибок полей: клиент показывает
 * текст у нужного поля по коду причины. Повторы (одно поле, одна причина) схлопываются.
 */
export const toProposalFieldErrors = (error: z.ZodError): ProposalFieldError[] => {
  const errors: ProposalFieldError[] = [];
  for (const issue of error.issues) {
    const field = fieldOf(issue.path);
    const reason = reasonOf(field, issue.code);
    if (errors.some((known) => known.field === field && known.reason === reason)) {
      continue;
    }
    errors.push({ field, reason, message: issue.message });
  }
  return errors;
};

/** Заявка посетителя на новую площадку. Непроверенная заявка публично недоступна. */
export const proposalSchema = z
  .object({
    id: z.uuid(),
    name: z.string().min(1),
    description: z.string().nullable(),
    address: z.string().nullable(),
    location: coordinateSchema,
    equipment: z.array(equipmentSchema),
    photoId: z.uuid().nullable(),
    status: proposalStatusSchema,
    createdAt: z.coerce.date(),
    decidedAt: z.coerce.date().nullable(),
    siteId: z.uuid().nullable(),
  })
  .strict();
export type Proposal = z.infer<typeof proposalSchema>;

/** Идентификатор фото в адресах API: uuid, другой формат до базы не доходит. */
export const photoIdSchema = z.uuid();

/** Идентификатор заявки в адресах API: uuid, другой формат до базы не доходит. */
export const proposalIdSchema = z.uuid();

/** Сохранённое фото: содержимое и размеры (ADR 0006). Формат всегда WebP. */
export const photoSchema = z
  .object({
    id: photoIdSchema,
    width: z.number().int().positive(),
    height: z.number().int().positive(),
    sizeBytes: z.number().int().positive(),
  })
  .strict();
export type Photo = z.infer<typeof photoSchema>;
