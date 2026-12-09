"use client";

import { type SiteSummary, messages } from "@playgrounds/shared";
import { useEffect, useRef, type KeyboardEvent } from "react";

import { MapPinIcon } from "./icons";
import styles from "./MapView.module.css";

type SiteCardProps = {
  site: SiteSummary;
  /** Гость: открыть окно «Подробнее». */
  onDetails: () => void;
  /**
   * Админ: карточка получает единственную кнопку «Редактировать» (спецификация
   * 0004 §«Карточка площадки», снимок 10) — «Подробнее» остаётся гостевым окном.
   */
  onEdit?: (() => void) | undefined;
  onClose: () => void;
};

/**
 * Карточка площадки справа внизу (прототип): название, крестик, описание, адрес и
 * одна кнопка — «Подробнее» у гостя, «Редактировать» в админке. Именованный диалог:
 * фокус переходит внутрь, Esc закрывает.
 */
export function SiteCard({ site, onDetails, onEdit, onClose }: SiteCardProps) {
  const actionButtonRef = useRef<HTMLButtonElement>(null);
  const titleId = `${site.id}-card-title`;

  // Фокус заходит в карточку вместе с ней: клавиатура сразу работает с кнопкой.
  useEffect(() => {
    actionButtonRef.current?.focus();
  }, []);

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === "Escape") {
      event.stopPropagation();
      onClose();
    }
  };

  return (
    <section
      role="dialog"
      aria-labelledby={titleId}
      className={styles.siteCard}
      data-testid="site-card"
      onKeyDown={handleKeyDown}
    >
      <div className={styles.cardHeader}>
        <h2 id={titleId} className={styles.cardTitle}>
          {site.name || messages["app.noName"]}
        </h2>
        <button
          type="button"
          className={styles.closeButton}
          aria-label={messages["map.close"]}
          onClick={onClose}
        >
          ×
        </button>
      </div>

      <p className={styles.cardText}>
        {site.description || messages["map.card.noDescription"]}
      </p>

      <p className={styles.cardAddress}>
        <MapPinIcon />
        <span>{site.address || messages["map.details.noAddress"]}</span>
      </p>

      {onEdit ? (
        <button
          ref={actionButtonRef}
          type="button"
          className={styles.primaryButton}
          onClick={onEdit}
          data-testid="admin-card-edit"
        >
          {messages["admin.sites.edit"]}
        </button>
      ) : (
        <button
          ref={actionButtonRef}
          type="button"
          className={styles.primaryButton}
          onClick={onDetails}
        >
          {messages["map.card.details"]}
        </button>
      )}
    </section>
  );
}
