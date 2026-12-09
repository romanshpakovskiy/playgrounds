"use client";

import dynamic from "next/dynamic";

import styles from "./admin.module.css";

/** Карта админки: тот же MapView в варианте admin (ADR 0009) — без серверного рендера. */
const MapView = dynamic(() => import("@/components/MapView"), { ssr: false });

/**
 * Оболочка админки после входа (ADR 0009): карта та же, что у гостя, плюс инструменты
 * админа — меню, очередь модерации и оранжевые метки заявок. Их компонует MapView;
 * выход и email живут в меню, вход остаётся за серверной проверкой cookie.
 */
export function AdminHome({ email }: { email: string }) {
  return (
    <div className={styles.shell} data-testid="admin-home">
      <MapView admin={{ email }} />
    </div>
  );
}
