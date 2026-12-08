"use client";

import { type SiteSummary, messages } from "@playgrounds/shared";
import { useEffect, useId, useRef } from "react";

import { PullUpBarIcon } from "./icons";
import { SiteDetails } from "./SiteDetails";
import styles from "./MapView.module.css";

type SiteModalProps = {
  site: SiteSummary;
  onClose: () => void;
};

/**
 * Окно «Подробнее» (прототип): 480 px поверх затемнения — фото площадки или заглушка,
 * название, описание, адрес; дополнительно снаряды, маршруты и объект OpenStreetMap.
 * Нативный `<dialog>` держит фокус внутри себя и закрывается клавишей Esc.
 */
export function SiteModal({ site, onClose }: SiteModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }
    dialog.showModal();
    return () => {
      // Компонент размонтируется, когда окно закрывают снаружи.
      if (dialog.open) {
        dialog.close();
      }
    };
  }, []);

  const photoUrl = site.photoId ? `/api/photos/${site.photoId}` : null;

  return (
    <dialog
      ref={dialogRef}
      className={styles.modal}
      aria-labelledby={titleId}
      data-testid="site-modal"
      onCancel={(event) => {
        // Esc: закрываем через состояние приложения, а не сам элемент.
        event.preventDefault();
        onClose();
      }}
    >
      <div className={styles.photo}>
        {photoUrl ? (
          // Фото уже перекодировано в WebP нужного размера при приёме (ADR 0006):
          // оптимизатор изображений Next.js здесь ничего не добавит.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photoUrl} alt={messages["map.details.photoAlt"]} className={styles.photoImage} />
        ) : (
          <div className={styles.photoMissing}>
            <PullUpBarIcon size={72} />
            <span>{messages["map.details.photoMissing"]}</span>
          </div>
        )}
      </div>

      <button
        type="button"
        className={`${styles.closeButton} ${styles.modalClose}`}
        aria-label={messages["map.close"]}
        onClick={onClose}
      >
        ×
      </button>

      <div className={styles.modalBody}>
        <h2 id={titleId} className={styles.modalTitle}>
          {site.name || messages["app.noName"]}
        </h2>

        <div className={styles.section}>
          <div className={styles.sectionLabel}>{messages["map.details.description"]}</div>
          <p className={styles.sectionText}>
            {site.description || messages["map.card.noDescription"]}
          </p>
        </div>

        <div className={styles.section}>
          <div className={styles.sectionLabel}>{messages["map.details.address"]}</div>
          <p className={styles.sectionText}>
            {site.address || messages["map.details.noAddress"]}
          </p>
        </div>

        <SiteDetails site={site} />
      </div>
    </dialog>
  );
}
