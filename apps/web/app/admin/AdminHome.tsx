"use client";

import { formatMessage, messages } from "@playgrounds/shared";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { PullUpBarIcon } from "@/components/icons";

import styles from "./admin.module.css";

/**
 * Минимальное состояние после входа: email и «Выйти». Меню, карту и модерацию
 * добавит TASK-45; выход и проверка сессии остаются здесь.
 */
export function AdminHome({ email }: { email: string }) {
  const router = useRouter();
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [failed, setFailed] = useState(false);

  const handleLogout = async () => {
    if (isLoggingOut) {
      return;
    }
    setIsLoggingOut(true);
    setFailed(false);
    try {
      const response = await fetch("/api/admin/session", { method: "DELETE" });
      // 204 — cookie удалена; 401 значит, что сессии уже нет. Оба случая ведут к форме входа.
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
    <section className={styles.card} data-testid="admin-home">
      <div className={styles.brand}>
        <span className={styles.brandIcon}>
          <PullUpBarIcon size={22} />
        </span>
        <span>Playgrounds</span>
      </div>

      <p className={styles.loggedIn} data-testid="admin-home-email">
        {formatMessage("admin.home.loggedInAs", { email })}
      </p>

      {failed && (
        <p role="alert" className={styles.error} data-testid="admin-logout-error">
          {messages["admin.login.error.unavailable"]}
        </p>
      )}

      <button
        type="button"
        className={styles.logout}
        onClick={handleLogout}
        disabled={isLoggingOut}
        data-testid="admin-logout"
      >
        {messages["admin.home.logout"]}
      </button>

      <Link className={styles.back} href="/">
        {messages["admin.home.back"]}
      </Link>
    </section>
  );
}
