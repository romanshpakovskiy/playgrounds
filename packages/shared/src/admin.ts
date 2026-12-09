import { z } from "zod";

import { formatMessage, pluralFormRu } from "./i18n";
import { proposalFieldErrorSchema, proposalSchema, proposalStatusSchema } from "./proposals";
import { siteSummarySchema } from "./sites";

/**
 * Email администратора сравнивается после trim и приведения к нижнему регистру,
 * поэтому схема сразу убирает пробелы по краям. Пароль не трогаем: пробелы могут быть
 * его частью (ADR 0007).
 */
export const adminEmailSchema = z.string().trim().max(254).pipe(z.email());

export const adminLoginSchema = z
  .object({
    email: adminEmailSchema,
    password: z.string().min(1).max(1024),
  })
  .strict();
export type AdminLogin = z.infer<typeof adminLoginSchema>;

/** Ответ GET /api/admin/session с действующей cookie. */
export const adminSessionSchema = z.object({ email: z.email() }).strict();
export type AdminSession = z.infer<typeof adminSessionSchema>;

/** Коды ошибок входа администратора: текст к ним берёт UI из i18n. */
export const adminAuthErrorSchema = z.enum([
  "invalid_email",
  "invalid_password",
  "invalid_request",
  "invalid_credentials",
  "too_many_attempts",
  "admin_login_disabled",
  "forbidden_origin",
]);
export type AdminAuthError = z.infer<typeof adminAuthErrorSchema>;

/** Лимит неудачных попыток входа: 5 за 15 минут (спецификация 0004, ADR 0007). */
export const ADMIN_LOGIN_LIMIT = {
  maxAttempts: 5,
  windowMs: 15 * 60 * 1000,
} as const;

/**
 * Запрос очереди модерации `GET /api/admin/proposals`: статус заявок, по умолчанию —
 * ожидающие решения. Статусы берутся из общей схемы, чтобы очередь и решения не разошлись.
 */
export const adminProposalsQuerySchema = z
  .object({ status: proposalStatusSchema.default("pending") })
  .strict();
export type AdminProposalsQuery = z.infer<typeof adminProposalsQuerySchema>;

/** Ответ `GET /api/admin/proposals`: заявки целиком, в общей форме `proposalSchema`. */
export const adminProposalsResponseSchema = z
  .object({ proposals: z.array(proposalSchema) })
  .strict();
export type AdminProposalsResponse = z.infer<typeof adminProposalsResponseSchema>;

/** Решение по заявке: «approve» или «reject» (спецификация 0004). */
export const adminProposalDecisionSchema = z
  .object({ decision: z.enum(["approve", "reject"]) })
  .strict();
export type AdminProposalDecision = z.infer<typeof adminProposalDecisionSchema>;

/** Ответ `POST /api/admin/proposals/{id}/decision`: заявка после решения. */
export const adminProposalDecisionResponseSchema = z
  .object({ proposal: proposalSchema })
  .strict();
export type AdminProposalDecisionResponse = z.infer<typeof adminProposalDecisionResponseSchema>;

/**
 * Коды ошибок модерации: текст к ним UI берёт из i18n, наружу уходит только код —
 * без адреса базы, IP и прочих деталей сервера.
 */
export const adminModerationErrorSchema = z.enum([
  "unauthorized",
  "forbidden_origin",
  "invalid_request",
  "proposal_not_found",
  "proposal_already_decided",
  "database_unavailable",
]);
export type AdminModerationError = z.infer<typeof adminModerationErrorSchema>;

/**
 * Ответ 201 маршрута `POST /api/admin/sites` и 200 маршрута `PATCH /api/admin/sites/[id]`:
 * площадка в общей форме, которой пользуется карта и карточка (ADR 0010/0011).
 */
export const adminSiteCreatedSchema = z
  .object({ site: siteSummarySchema })
  .strict();
export type AdminSiteCreated = z.infer<typeof adminSiteCreatedSchema>;

/**
 * Ответ 400 того же маршрута: что именно не принято. Код ошибки — свой
 * (`invalid_site`), а ошибки полей — та же общая структура, что у заявок:
 * форма показывает их у своих полей (ADR 0010 §1).
 */
export const adminSiteErrorsSchema = z
  .object({
    error: z.literal("invalid_site"),
    errors: z.array(proposalFieldErrorSchema).min(1),
  })
  .strict();
export type AdminSiteErrors = z.infer<typeof adminSiteErrorsSchema>;

/**
 * Коды ошибок прямого добавления площадки. `internal_error` — неожиданный сбой
 * обработки фото; наружу уходит только код.
 */
export const adminSiteErrorSchema = z.enum([
  "unauthorized",
  "forbidden_origin",
  "invalid_request",
  "invalid_site",
  "database_unavailable",
  "internal_error",
]);
export type AdminSiteError = z.infer<typeof adminSiteErrorSchema>;

/**
 * Явное действие с существующим фото при правке площадки (ADR 0011 §1). Замены в
 * списке нет: её означает сам файл `photo` в multipart-форме. Отсутствие и файла,
 * и действия — «оставить как есть».
 */
export const adminSitePhotoActionSchema = z.enum(["keep", "remove"]);
export type AdminSitePhotoAction = z.infer<typeof adminSitePhotoActionSchema>;

/**
 * Подзаголовок очереди в русских формах: «1 площадка ждёт решения»,
 * «2 площадки ждут решения», «5 площадок ждут решения» (спецификация 0004).
 */
export const adminQueueCount = (count: number): string =>
  formatMessage(`admin.queue.count.${pluralFormRu(count)}`, { count });
