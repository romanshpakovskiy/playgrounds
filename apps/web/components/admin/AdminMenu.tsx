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
  /** Открыть форму добавления площадки (TASK-46): первый пункт меню. */
  onAddSite: () => void;
  /** Открыть очередь модерации. */
  onOpenModeration: () => void;
};

/**
 * Меню администратора (прототип, спецификация 0004): 260 px под плашкой слева.
 * «Добавить площадку» открывает общую форму в админском режиме (ADR 0010). Выход
 * переехал сюда из заглушки TASK-44: cookie удаляется так же, страница обновляется
 * и возвращает форму входа.
 */
export function AdminMenu({ email, pendingCount, onClose, onAddSite, onOpenModeration }: AdminMenuProps) {
  const router = useRouter();
  const menuRef = useRef<HTMLDivElement>(null);
  const addSiteRef = useRef<HTMLButtonElement>(null);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [failed, setFailed] = useState(false);

  // Фокус заходит в меню вместе с ним — на первый пункт; Esc закрывает и возвращает
  // его кнопке.
  useEffect(() => {
    addSiteRef.current?.focus();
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
    // role="group" даёт aria-label смысл: без роли дикторы подпись контейнера не читают.
    <div
      ref={menuRef}
      className={styles.menu}
      data-testid="admin-menu"
      role="group"
      aria-label={messages["admin.menu.title"]}
    >
      <button
        ref={addSiteRef}
        type="button"
        className={styles.menuItem}
        onClick={onAddSite}
        data-testid="admin-menu-add-site"
      >
        {messages["admin.menu.addSite"]}
      </button>

      <button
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
