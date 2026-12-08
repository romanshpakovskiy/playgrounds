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
