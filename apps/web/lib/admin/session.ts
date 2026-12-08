import { createHmac, hkdfSync, timingSafeEqual } from "node:crypto";

/**
 * Stateless-сессия администратора: HMAC-подписанная cookie без таблицы в базе (ADR 0007).
 * Смена `ADMIN_PASSWORD_HASH` меняет ключ подписи и завершает все старые сессии.
 */
export const SESSION_COOKIE_NAME = "admin_session";
export const SESSION_TTL_SECONDS = 12 * 60 * 60;

const SESSION_VERSION = "v1";
const SESSION_LABEL = "session-v1";

export type CreateSessionOptions = {
  /** Текущее время в миллисекундах; тесты передают его, чтобы не зависеть от часов. */
  now?: number | undefined;
  ttlSeconds?: number | undefined;
};

export type VerifySessionOptions = {
  now?: number | undefined;
  /** Email из env: сессия, выданная другому адресату, не принимается. */
  expectedEmail?: string | undefined;
};

const sessionKey = (passwordHash: string): Buffer =>
  Buffer.from(hkdfSync("sha256", passwordHash, Buffer.alloc(0), SESSION_LABEL, 32));

const sign = (payload: string, passwordHash: string): Buffer =>
  createHmac("sha256", sessionKey(passwordHash)).update(payload).digest();

/** Значение cookie: `v1.<exp>.<emailB64url>.<sig>`, exp — Unix-время истечения. */
export const createSessionToken = (
  email: string,
  passwordHash: string,
  options: CreateSessionOptions = {},
): string => {
  const now = options.now ?? Date.now();
  const ttl = options.ttlSeconds ?? SESSION_TTL_SECONDS;
  const expiresAt = Math.floor(now / 1000) + ttl;
  const emailPart = Buffer.from(email, "utf8").toString("base64url");
  const payload = `${SESSION_VERSION}.${expiresAt}.${emailPart}`;
  return `${payload}.${sign(payload, passwordHash).toString("base64url")}`;
};

/**
 * Проверяет подпись, срок и адресата. Возвращает email из токена или null.
 * Битое значение не бросает исключение: вызывающий отвечает 401.
 */
export const verifySessionToken = (
  token: string,
  passwordHash: string,
  options: VerifySessionOptions = {},
): string | null => {
  const parts = token.split(".");
  if (parts.length !== 4) {
    return null;
  }
  const [version, expRaw, emailPart, signatureRaw] = parts;
  if (version !== SESSION_VERSION || expRaw === undefined || emailPart === undefined || signatureRaw === undefined) {
    return null;
  }

  const payload = `${version}.${expRaw}.${emailPart}`;
  const expected = sign(payload, passwordHash);
  let signature: Buffer;
  try {
    signature = Buffer.from(signatureRaw, "base64url");
  } catch {
    return null;
  }
  if (signature.length !== expected.length || !timingSafeEqual(signature, expected)) {
    return null;
  }

  const expiresAt = Number(expRaw);
  if (!Number.isSafeInteger(expiresAt)) {
    return null;
  }
  const now = options.now ?? Date.now();
  if (expiresAt <= Math.floor(now / 1000)) {
    return null;
  }

  let email: string;
  try {
    email = Buffer.from(emailPart, "base64url").toString("utf8");
  } catch {
    return null;
  }
  if (email.length === 0) {
    return null;
  }
  if (options.expectedEmail !== undefined && email !== options.expectedEmail) {
    return null;
  }
  return email;
};

/**
 * Secure выставляется в production. Переключатель `ADMIN_COOKIE_SECURE=0` нужен только
 * e2e на loopback по HTTP; production-поведение он не меняет.
 */
export const secureCookiesByDefault = (): boolean => {
  if (process.env.ADMIN_COOKIE_SECURE === "0") {
    return false;
  }
  if (process.env.ADMIN_COOKIE_SECURE === "1") {
    return true;
  }
  return process.env.NODE_ENV === "production";
};

export type CookieOptions = {
  secure?: boolean | undefined;
};

const cookieAttributes = (secure: boolean): string =>
  `Path=/; HttpOnly; SameSite=Strict${secure ? "; Secure" : ""}`;

export const serializeSessionCookie = (token: string, options: CookieOptions = {}): string => {
  const secure = options.secure ?? secureCookiesByDefault();
  return `${SESSION_COOKIE_NAME}=${token}; ${cookieAttributes(secure)}; Max-Age=${SESSION_TTL_SECONDS}`;
};

export const serializeClearSessionCookie = (options: CookieOptions = {}): string => {
  const secure = options.secure ?? secureCookiesByDefault();
  return `${SESSION_COOKIE_NAME}=; ${cookieAttributes(secure)}; Max-Age=0`;
};

/** Достаёт cookie сессии из заголовка запроса; null — cookie нет или она пустая. */
export const readSessionCookie = (request: Request): string | null => {
  const header = request.headers.get("cookie");
  if (!header) {
    return null;
  }
  for (const pair of header.split(";")) {
    const [name, ...rest] = pair.trim().split("=");
    if (name === SESSION_COOKIE_NAME) {
      const value = rest.join("=");
      return value.length > 0 ? value : null;
    }
  }
  return null;
};
