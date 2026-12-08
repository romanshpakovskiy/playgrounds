import { z } from "zod";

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
