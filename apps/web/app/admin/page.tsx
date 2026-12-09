import type { Metadata } from "next";
import { cookies } from "next/headers";
import { messages } from "@playgrounds/shared";

import { readAdminCredentials } from "@/lib/admin/env";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/admin/session";

import { AdminHome } from "./AdminHome";
import { AdminLogin } from "./AdminLogin";
import styles from "./admin.module.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: messages["admin.login.title"],
  robots: { index: false, follow: false },
};

/**
 * `/admin`: без сессии — форма входа поверх карты, с сессией — оболочка админской
 * карты (ADR 0009). Cookie проверяется на сервере; клиент не решает, пускать ли в админку.
 */
export default async function AdminPage() {
  const credentials = readAdminCredentials();
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value ?? null;
  const email =
    credentials !== null && token !== null
      ? verifySessionToken(token, credentials.passwordHash, {
          expectedEmail: credentials.email,
        })
      : null;

  return (
    <>
      {email !== null ? (
        <AdminHome email={email} />
      ) : (
        <main className={styles.page}>
          <AdminLogin />
        </main>
      )}
    </>
  );
}
