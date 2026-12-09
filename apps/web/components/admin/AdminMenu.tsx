"use client";

import { messages } from "@playgrounds/shared";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import styles from "./admin.module.css";

type AdminMenuProps = {
  /** Email администратора — из подписанной cookie, показывается в меню. */
  email: string;
  /** Сколько заявок ждёт решения: чип-счётчик рядом с пунктом «На модерации». */
  pendingCount: number;
  /** Закрыть меню: фокус возвращается на кнопку «Меню». */
  onClose: () => void;
  /** Открыть очередь модерации. */
  onOpenModeration: () => void;
};

/**
 * Меню администратора (прототип, спецификация 0004): 260 px под плашкой слева.
 * «Добавить площадку» — заглушка до TASK-46. Выход переехал сюда из заглушки TASK-44:
 * cookie удаляется так же, страница обновляется и возвращает форму входа.
 */
export function AdminMenu({ email, pendingCount, onClose, onOpenModeration }: AdminMenuProps) {
  const router = useRouter();
  const menuRef = useRef<HTMLDivElement>(null);
  const moderationRef = useRef<HTMLButtonElement>(null);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [failed, setFailed] = useState(false);

  // Фокус заходит в меню вместе с ним; Esc закрывает и возвращает его кнопке.
  useEffect(() => {
    moderationRef.current?.focus();
    const closeOnEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

  const handleLogout = async () => {
    if (isLoggingOut) {
      return;
    }
    setIsLoggingOut(true);
    setFailed(false);
    try {
      const response = await fetch("/api/admin/session", { method: "DELETE" });
      // 204 — cookie удалена; 401 значит, что сессии уже нет. Оба ведут к форме входа.
      if (response.ok || response.status === 401) {
        router.refresh();
        return;
      }
      setFailed(true);
    } catch {
      setFailed(true);
    } finally {
      setIsLoggingOut(false);
    }
  };

  return (
    <div ref={menuRef} className={styles.menu} data-testid="admin-menu" aria-label={messages["admin.menu.title"]}>
      {/* TASK-46 подключит сюда форму добавления площадки; сейчас пункт закрыт. */}
      <button type="button" className={styles.menuItem} disabled>
        {messages["admin.menu.addSite"]}
      </button>

      <button
        ref={moderationRef}
        type="button"
        className={styles.menuItem}
        onClick={onOpenModeration}
        data-testid="admin-menu-moderation"
      >
        <span className={styles.menuItemCount}>
          {messages["admin.menu.moderation"]}
          <span className={styles.pendingChip} data-testid="admin-menu-counter">
            {pendingCount}
          </span>
        </span>
      </button>

      <div className={styles.menuDivider} />

      <p className={styles.menuEmail} data-testid="admin-home-email">
        {email}
      </p>

      {failed && (
        <p role="alert" className={styles.menuError} data-testid="admin-logout-error">
          {messages["admin.menu.logoutError"]}
        </p>
      )}

      <button
        type="button"
        className={`${styles.menuItem} ${styles.menuLogout}`}
        onClick={handleLogout}
        disabled={isLoggingOut}
        data-testid="admin-logout"
      >
        {messages["admin.home.logout"]}
      </button>
    </div>
  );
}
