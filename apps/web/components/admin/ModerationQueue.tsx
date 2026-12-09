"use client";

import {
  adminQueueCount,
  messages,
  type Proposal,
} from "@playgrounds/shared";
import { useEffect, useRef, type RefObject } from "react";

import styles from "./admin.module.css";

/** Ширина очереди на широком экране: верхний ряд и подпись OSM отступают на неё. */
export const QUEUE_PANEL_WIDTH = 320;

type ModerationQueueProps = {
  /** Ожидающие заявки — старые раньше, как их отдаёт очередь. */
  proposals: readonly Proposal[];
  /** Выбранная заявка: её окно открыто, элемент подсвечен. */
  selectedId: string | null;
  onSelect: (id: string) => void;
  /** Закрыть очередь: фокус возвращается на кнопку «Меню». */
  onClose: () => void;
  /** Кнопка «Меню»: ей возвращается фокус при закрытии очереди. */
  returnFocusTo: RefObject<HTMLElement | null>;
};

/**
 * Очередь модерации (прототип, спецификация 0004): панель 320 px слева, на узком
 * экране — нижний лист, как панель фильтров. Элемент: оранжевый кружок, название,
 * адрес; выбранный подсвечен. Пустое состояние объясняет, что всё проверено.
 */
export function ModerationQueue({
  proposals,
  selectedId,
  onSelect,
  onClose,
  returnFocusTo,
}: ModerationQueueProps) {
  const listRef = useRef<HTMLDivElement>(null);

  // Фокус заходит в очередь; Esc закрывает и возвращает его кнопке «Меню».
  useEffect(() => {
    const focusTarget = listRef.current?.querySelector<HTMLElement>("button");
    (focusTarget ?? listRef.current)?.focus();
    const closeOnEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

  // Размонтировалась очередь — фокус возвращается туда, откуда пришли. Кнопка «Меню»
  // всегда на странице: ссылку снимаем на монтировании, к закрытию она не устареет.
  useEffect(() => {
    const trigger = returnFocusTo.current;
    return () => {
      trigger?.focus();
    };
  }, [returnFocusTo]);

  const close = () => {
    // Кнопка «Меню» могла уже получить фокус по Esc: не уводим его повторно.
    returnFocusTo.current?.focus();
    onClose();
  };

  return (
    <aside
      className={styles.queue}
      data-testid="moderation-queue"
      aria-label={messages["admin.queue.title"]}
    >
      <div className={styles.queueHeader}>
        <h2 className={styles.queueTitle}>{messages["admin.queue.title"]}</h2>
        <button
          type="button"
          className={styles.queueClose}
          aria-label={messages["admin.queue.close"]}
          onClick={close}
          data-testid="queue-close"
        >
          ×
        </button>
      </div>

      <p className={styles.queueSub} data-testid="queue-count">
        {proposals.length > 0 ? adminQueueCount(proposals.length) : messages["admin.queue.emptyCount"]}
      </p>

      {proposals.length === 0 ? (
        <div className={styles.queueEmpty} data-testid="queue-empty">
          <span>{messages["admin.queue.empty"]}</span>
        </div>
      ) : (
        <div ref={listRef} className={styles.queueList} tabIndex={-1}>
          {proposals.map((proposal) => (
            <button
              key={proposal.id}
              type="button"
              className={styles.queueItem}
              aria-current={proposal.id === selectedId ? "true" : undefined}
              onClick={() => onSelect(proposal.id)}
              data-testid="queue-item"
            >
              <span className={styles.queueDot} aria-hidden="true" />
              <span className={styles.queueItemText}>
                <span className={styles.queueItemName}>{proposal.name}</span>
                {proposal.address && (
                  <span className={styles.queueItemAddress}>{proposal.address}</span>
                )}
              </span>
            </button>
          ))}
        </div>
      )}
    </aside>
  );
}
