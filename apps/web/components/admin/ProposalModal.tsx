"use client";

import {
  formatMessage,
  messages,
  type Proposal,
} from "@playgrounds/shared";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";

import { findNearbyDuplicate, type NearbyDuplicate } from "@/app/lib/proposals";
import { adminPhotoUrl, decideProposal } from "@/app/lib/admin/proposals";

import { PullUpBarIcon } from "../icons";
import mapStyles from "../MapView.module.css";
import styles from "./admin.module.css";

/** Успешное решение: окно закрывается, очередь и карта перечитываются. */
export type ProposalDecisionResult = {
  decision: "approve" | "reject";
  name: string;
};

type ProposalModalProps = {
  proposal: Proposal;
  /** Решение принято: сообщение и обновление берёт на себя карта. */
  onDecided: (result: ProposalDecisionResult) => void;
  /** Очередь устарела (409): перечитай её, окно остаётся для пояснения. */
  onQueueStale: () => void;
  onClose: () => void;
};

type DecisionError = "already_decided" | "unavailable";

const errorText = (error: DecisionError): string =>
  error === "already_decided"
    ? messages["admin.review.alreadyDecided"]
    : messages["admin.review.error"];

const metersRounded = (meters: number): number => Math.max(1, Math.round(meters));

/**
 * Окно заявки (прототип, спецификация 0004): 480 px поверх затемнения — фото заявки
 * или заглушка, чип «На модерации», название, описание, адрес, снаряды, отметка
 * источника и подсказка о возможном дубле (ADR 0008 §4). Подсказка не блокирует
 * решение. Нативный `<dialog>` держит фокус внутри себя и закрывается клавишей Esc.
 */
export function ProposalModal({ proposal, onDecided, onQueueStale, onClose }: ProposalModalProps) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [isDeciding, setIsDeciding] = useState(false);
  const [decisionError, setDecisionError] = useState<DecisionError | null>(null);
  const [duplicate, setDuplicate] = useState<NearbyDuplicate | null>(null);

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

  // Дубль ищется при открытии окна и не блокирует кнопки (ADR 0008 §4). Ответ приходит
  // асинхронно; окно всегда смонтировано с одной заявкой, так что сбрасывать нечего.
  useEffect(() => {
    let active = true;
    void findNearbyDuplicate(proposal.location).then((found) => {
      if (active) {
        setDuplicate(found);
      }
    });
    return () => {
      active = false;
    };
  }, [proposal.location]);

  const decide = async (decision: "approve" | "reject") => {
    if (isDeciding) {
      return;
    }
    setIsDeciding(true);
    setDecisionError(null);
    const result = await decideProposal(proposal.id, decision);
    setIsDeciding(false);

    if (result.ok) {
      onDecided({ decision, name: proposal.name });
      return;
    }
    if (result.kind === "unauthorized") {
      // Сессия истекла: серверная страница вернёт форму входа.
      router.refresh();
      return;
    }
    if (result.kind === "already_decided") {
      // Кто-то уже решил по этой заявке: очередь перечитывается, окно поясняет.
      setDecisionError("already_decided");
      onQueueStale();
      return;
    }
    setDecisionError("unavailable");
  };

  const photoUrl = proposal.photoId ? adminPhotoUrl(proposal.photoId) : null;

  return (
    <dialog
      ref={dialogRef}
      className={mapStyles.modal}
      aria-labelledby={titleId}
      data-testid="proposal-modal"
      onCancel={(event) => {
        // Esc: закрываем через состояние приложения, а не сам элемент.
        event.preventDefault();
        onClose();
      }}
    >
      <div className={styles.proposalPhoto} data-testid="proposal-photo-zone">
        {photoUrl ? (
          // Фото уже перекодировано в WebP при приёме; оптимизатор Next.js ничего не добавит.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={photoUrl}
            alt={messages["admin.review.photoAlt"]}
            className={mapStyles.photoImage}
            data-testid="proposal-photo"
          />
        ) : (
          <div className={styles.proposalPhotoMissing}>
            <PullUpBarIcon size={48} />
            <span>{messages["admin.review.noPhoto"]}</span>
          </div>
        )}
        <span className={`${styles.pendingChip} ${styles.photoChip}`}>
          {messages["admin.review.statusChip"]}
        </span>
        {photoUrl && <span className={styles.photoCaption}>{messages["admin.review.photoCaption"]}</span>}
      </div>

      <button
        type="button"
        className={`${mapStyles.closeButton} ${mapStyles.modalClose}`}
        aria-label={messages["map.close"]}
        onClick={onClose}
        data-testid="proposal-close"
      >
        ×
      </button>

      <div className={mapStyles.modalBody}>
        <h2 id={titleId} className={mapStyles.modalTitle}>
          {proposal.name}
        </h2>

        <div className={mapStyles.section}>
          <div className={mapStyles.sectionLabel}>{messages["map.details.description"]}</div>
          <p className={mapStyles.sectionText}>
            {proposal.description || messages["map.card.noDescription"]}
          </p>
        </div>

        <div className={mapStyles.section}>
          <div className={mapStyles.sectionLabel}>{messages["map.details.address"]}</div>
          <p className={mapStyles.sectionText}>
            {proposal.address || messages["map.details.noAddress"]}
          </p>
        </div>

        <div className={mapStyles.section}>
          <div className={mapStyles.sectionLabel}>{messages["map.details.equipment"]}</div>
          {proposal.equipment.length > 0 ? (
            <div className={mapStyles.chips}>
              {proposal.equipment.map((equipment) => (
                <span key={equipment} className={mapStyles.chip}>
                  {messages[`map.filter.${equipment}` as keyof typeof messages]}
                </span>
              ))}
            </div>
          ) : (
            <p className={mapStyles.sectionText}>{messages["map.details.noEquipment"]}</p>
          )}
        </div>

        <div className={mapStyles.section}>
          <span className={styles.sourceMark}>{messages["admin.review.source"]}</span>
        </div>

        {duplicate && (
          <div className={mapStyles.section}>
            <p className={styles.duplicateHint} data-testid="proposal-duplicate">
              {formatMessage("admin.review.duplicate", {
                name: duplicate.name ?? messages["app.noName"],
                meters: metersRounded(duplicate.distanceMeters),
              })}
            </p>
          </div>
        )}
      </div>

      <div className={styles.proposalFooter}>
        {decisionError !== null && (
          <p role="alert" className={styles.decisionError} data-testid="proposal-error">
            {errorText(decisionError)}
          </p>
        )}

        <div className={styles.proposalActions}>
          <button
            type="button"
            className={`${styles.decisionButton} ${styles.rejectButton}`}
            onClick={() => void decide("reject")}
            disabled={isDeciding}
            data-testid="proposal-reject"
          >
            {messages["admin.review.reject"]}
          </button>
          <button
            type="button"
            className={`${styles.decisionButton} ${styles.approveButton}`}
            onClick={() => void decide("approve")}
            disabled={isDeciding}
            data-testid="proposal-approve"
          >
            {messages["admin.review.approve"]}
          </button>
        </div>
      </div>
    </dialog>
  );
}
