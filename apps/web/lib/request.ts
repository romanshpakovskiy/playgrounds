/**
 * IP посетителя из заголовков прокси: `x-real-ip`, затем последний `x-forwarded-for`
 * (его добавляет ближайший доверенный прокси), иначе общий ключ `unknown` для локальной
 * разработки. Общий модуль: им пользуются и лимитер входа администратора (ADR 0007),
 * и лимитер заявок (ADR 0008). Сам адрес нигде не сохраняется и не логируется —
 * из него сразу сворачивается ключ HMAC.
 */
export const clientIp = (request: Request): string => {
  const realIp = request.headers.get("x-real-ip")?.split(",")[0]?.trim();
  if (realIp !== undefined && realIp.length > 0) {
    return realIp;
  }
  const forwarded = request.headers
    .get("x-forwarded-for")
    ?.split(",")
    .map((value) => value.trim())
    .filter((value) => value.length > 0);
  return forwarded !== undefined && forwarded.length > 0
    ? (forwarded[forwarded.length - 1] as string)
    : "unknown";
};
