"use client";

import { type SiteSummary, messages } from "@playgrounds/shared";
import { useEffect, useRef, type KeyboardEvent } from "react";

import { MapPinIcon } from "./icons";
import styles from "./MapView.module.css";

type SiteCardProps = {
  site: SiteSummary;
  onDetails: () => void;
  onClose: () => void;
};

/**
 * Карточка площадки справа внизу (прототип): название, крестик, описание, адрес и кнопка
 * «Подробнее». Именованный диалог: фокус переходит внутрь, Esc закрывает.
 */
export function SiteCard({ site, onDetails, onClose }: SiteCardProps) {
  const detailsButtonRef = useRef<HTMLButtonElement>(null);
  const titleId = `${site.id}-card-title`;

  // Фокус заходит в карточку вместе с ней: клавиатура сразу работает с кнопкой «Подробнее».
  useEffect(() => {
    detailsButtonRef.current?.focus();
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

      <button
        ref={detailsButtonRef}
        type="button"
        className={styles.primaryButton}
        onClick={onDetails}
      >
        {messages["map.card.details"]}
      </button>
    </section>
  );
}
