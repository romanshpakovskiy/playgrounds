import { config } from "dotenv";

import { closeDb, getDb } from "./connection";
import { deleteRejectedProposals } from "./queries/proposals";

// Локально те же настройки, что у сеялки и dev-сервера; cron хоста задаёт свои.
config({ path: ".env", quiet: true });

/** Срок хранения отклонённой заявки без фото (спецификация 0004, ADR 0012). */
const RETENTION_DAYS = 90;

/**
 * Плановая очистка отклонённых заявок (ADR 0012): удаляет записи, решённые раньше
 * чем 90 дней назад, вместе с остатками их фото — само отклонение удаляет фото
 * сразу, запись живёт до границы. Печатает границу и число удалённых; «нечего
 * удалять» — нормальный результат. Запуск — `pnpm cleanup:proposals`: cron хоста
 * раз в неделю или вручную, не реже раза в месяц (регламент, раздел «Очистка»).
 */
const cleanup = async (): Promise<void> => {
  try {
    const cutoff = new Date(Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000);
    const removed = await deleteRejectedProposals(getDb(), cutoff);
    console.log(
      `Удалено отклонённых заявок: ${removed} (решённые до ${cutoff.toISOString()}).`,
    );
  } finally {
    await closeDb();
  }
};

cleanup().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
