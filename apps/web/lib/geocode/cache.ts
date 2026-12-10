/**
 * Короткий TTL-кэш ответов геокодера (ADR 0013 §2): соседние клики по карте бьют
 * в одну запись, апстрим не дергается. Кэшируется и «не нашлось» — повторный
 * клик рядом с безадресной точкой не должен снова звать Nominatim. Сбой
 * апстрима не кэшируется: минутная неисправность не должна закрепляться.
 */

export type GeocodeCacheOptions = {
  ttlMs: number;
  maxEntries: number;
  /** Внедряемые часы: тесты не ждут настоящие десять минут. */
  now?: (() => number) | undefined;
};

export type GeocodeCache = {
  /** undefined — записи нет; null — «улицы не нашлось» (это тоже результат). */
  get(key: string): string | null | undefined;
  set(key: string, address: string | null): void;
};

export const createGeocodeCache = ({
  ttlMs,
  maxEntries,
  now = Date.now,
}: GeocodeCacheOptions): GeocodeCache => {
  const entries = new Map<string, { address: string | null; expiresAt: number }>();

  // Ленивая очистка: просроченные записи не копятся в памяти.
  const prune = (at: number) => {
    for (const [key, entry] of entries) {
      if (entry.expiresAt <= at) {
        entries.delete(key);
      }
    }
  };

  return {
    get(key) {
      const at = now();
      prune(at);
      return entries.get(key)?.address;
    },

    set(key, address) {
      const at = now();
      prune(at);
      // Потолок размера: кэш — вежливость; старейшие записи уступают место новым.
      while (entries.size >= maxEntries) {
        const oldest = entries.keys().next().value;
        if (oldest === undefined) {
          break;
        }
        entries.delete(oldest);
      }
      entries.set(key, { address, expiresAt: at + ttlMs });
    },
  };
};
