/**
 * Рекорд в localStorage. Серверной части нет: это единственное, что игра хранит в браузере.
 *
 * Хранилище бывает недоступно целиком (приватный режим, sandbox-фрейм) или бросает
 * ошибку на каждой операции (квота). Все функции глотают ошибки и возвращают null/false —
 * без хранилища игра просто идёт без рекорда.
 */

/** Ключ с префиксом проекта, чтобы не пересекаться с чужими записями на домене. */
export const BEST_SCORE_KEY = "playgrounds.game.best-score";

/** Рекорд хранится строкой из цифр; всё остальное считается повреждённой записью. */
export function parseBestScore(raw: string | null): number | null {
  if (raw === null) {
    return null;
  }
  const text = raw.trim();
  if (!/^\d+$/.test(text)) {
    return null;
  }
  const value = Number(text);
  return Number.isSafeInteger(value) ? value : null;
}

/** localStorage или null, если браузер его не даёт. */
export function getStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function readBestScore(storage: Storage | null): number | null {
  if (storage === null) {
    return null;
  }
  try {
    return parseBestScore(storage.getItem(BEST_SCORE_KEY));
  } catch {
    return null;
  }
}

/** Записывает рекорд и сообщает, получилось ли. */
export function writeBestScore(storage: Storage | null, score: number): boolean {
  if (storage === null || !Number.isSafeInteger(score) || score < 0) {
    return false;
  }
  try {
    storage.setItem(BEST_SCORE_KEY, String(score));
    return true;
  } catch {
    return false;
  }
}
