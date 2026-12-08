import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

/**
 * Пароль администратора хранится строкой `scrypt:N:r:p:salt:hash` (ADR 0007).
 * Разделитель `:` выбран вместо `$`: Next.js раскрывает `$VAR` в `.env`, и хеш
 * с `$salt`/`$hash` был бы испорчен при загрузке переменных.
 */
export type ScryptParams = {
  N: number;
  r: number;
  p: number;
};

export type ParsedPasswordHash = ScryptParams & {
  salt: Buffer;
  hash: Buffer;
};

export const SCRYPT_DEFAULTS = {
  N: 32768,
  r: 8,
  p: 1,
  keylen: 64,
  saltBytes: 16,
  maxmem: 64 * 1024 * 1024,
} as const;

const BASE64URL = /^[A-Za-z0-9_-]+$/;
const MIN_N = 1024;
const MAX_N = 1 << 20;
const MAX_R = 32;
const MAX_P = 16;
const MIN_SALT_BYTES = 8;
const MAX_SALT_BYTES = 64;
const MIN_HASH_BYTES = 16;
const MAX_HASH_BYTES = 128;

const isPowerOfTwo = (value: number): boolean => value > 0 && (value & (value - 1)) === 0;

/** Разумные границы: опечатка в `.env` не должна превратиться в зависание процесса. */
const isSafeParams = ({ N, r, p }: ScryptParams): boolean =>
  Number.isSafeInteger(N) &&
  Number.isSafeInteger(r) &&
  Number.isSafeInteger(p) &&
  isPowerOfTwo(N) &&
  N >= MIN_N &&
  N <= MAX_N &&
  r >= 1 &&
  r <= MAX_R &&
  p >= 1 &&
  p <= MAX_P &&
  128 * N * r <= SCRYPT_DEFAULTS.maxmem;

const parseInteger = (value: string): number | null => {
  if (!/^\d+$/.test(value)) {
    return null;
  }
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : null;
};

const decodeBase64Url = (value: string): Buffer | null => {
  if (!BASE64URL.test(value)) {
    return null;
  }
  return Buffer.from(value, "base64url");
};

/**
 * Разбирает строку хеша. null — строка не является корректным scrypt-хешем:
 * такой администратор считается ненастроенным, вход закрыт.
 */
export const parsePasswordHash = (encoded: string): ParsedPasswordHash | null => {
  const parts = encoded.split(":");
  if (parts.length !== 6) {
    return null;
  }
  const [scheme, nRaw, rRaw, pRaw, saltRaw, hashRaw] = parts;
  if (scheme !== "scrypt" || nRaw === undefined || rRaw === undefined || pRaw === undefined) {
    return null;
  }

  const N = parseInteger(nRaw);
  const r = parseInteger(rRaw);
  const p = parseInteger(pRaw);
  if (N === null || r === null || p === null || !isSafeParams({ N, r, p })) {
    return null;
  }

  const salt = saltRaw === undefined ? null : decodeBase64Url(saltRaw);
  const hash = hashRaw === undefined ? null : decodeBase64Url(hashRaw);
  if (
    salt === null ||
    hash === null ||
    salt.length < MIN_SALT_BYTES ||
    salt.length > MAX_SALT_BYTES ||
    hash.length < MIN_HASH_BYTES ||
    hash.length > MAX_HASH_BYTES
  ) {
    return null;
  }

  return { N, r, p, salt, hash };
};

const deriveKey = (
  password: string,
  salt: Buffer,
  keylen: number,
  { N, r, p }: ScryptParams,
): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    scrypt(
      password,
      salt,
      keylen,
      { N, r, p, maxmem: SCRYPT_DEFAULTS.maxmem },
      (error, derivedKey) => {
        if (error) {
          reject(error);
          return;
        }
        resolve(derivedKey);
      },
    );
  });

/** Генерирует строку для `ADMIN_PASSWORD_HASH`; сам пароль никуда не выводится. */
export const hashPassword = async (
  password: string,
  params: ScryptParams = {
    N: SCRYPT_DEFAULTS.N,
    r: SCRYPT_DEFAULTS.r,
    p: SCRYPT_DEFAULTS.p,
  },
): Promise<string> => {
  if (!isSafeParams(params)) {
    throw new Error("Unsafe scrypt parameters");
  }
  const salt = randomBytes(SCRYPT_DEFAULTS.saltBytes);
  const hash = await deriveKey(password, salt, SCRYPT_DEFAULTS.keylen, params);
  return `scrypt:${params.N}:${params.r}:${params.p}:${salt.toString("base64url")}:${hash.toString("base64url")}`;
};

/**
 * Проверяет пароль асинхронным scrypt и сравнивает байты за постоянное время.
 * Битая строка хеша — false, а не исключение: вызывающий отвечает как при неверных данных.
 */
export const verifyPassword = async (password: string, encoded: string): Promise<boolean> => {
  const parsed = parsePasswordHash(encoded);
  if (!parsed) {
    return false;
  }

  try {
    const derived = await deriveKey(password, parsed.salt, parsed.hash.length, parsed);
    return derived.length === parsed.hash.length && timingSafeEqual(derived, parsed.hash);
  } catch {
    return false;
  }
};
