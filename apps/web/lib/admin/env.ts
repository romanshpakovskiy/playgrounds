import { adminEmailSchema } from "@playgrounds/shared";

import { parsePasswordHash } from "./password";

export type AdminCredentials = {
  email: string;
  passwordHash: string;
};

/** Email сравнивается после trim и приведения к нижнему регистру (ADR 0007). */
export const normalizeEmail = (email: string): string => email.trim().toLowerCase();

/**
 * Читает `ADMIN_EMAIL` и `ADMIN_PASSWORD_HASH` лениво, без кеша и значений по умолчанию.
 * null — вход закрыт: переменных нет, email некорректен или хеш не разбирается.
 */
export const readAdminCredentials = (): AdminCredentials | null => {
  const rawEmail = process.env.ADMIN_EMAIL;
  const passwordHash = process.env.ADMIN_PASSWORD_HASH;
  if (rawEmail === undefined || passwordHash === undefined || passwordHash.length === 0) {
    return null;
  }

  const email = adminEmailSchema.safeParse(rawEmail);
  if (!email.success) {
    return null;
  }
  if (parsePasswordHash(passwordHash) === null) {
    return null;
  }

  return { email: normalizeEmail(email.data), passwordHash };
};
