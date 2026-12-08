"use client";

import { adminLoginSchema, messages } from "@playgrounds/shared";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent } from "react";

import { PullUpBarIcon } from "@/components/icons";

import styles from "./admin.module.css";

type LoginError = "email" | "password" | "credentials" | "rateLimit" | "disabled" | "unavailable";

const errorText: Record<LoginError, string> = {
  email: messages["admin.login.error.email"],
  password: messages["admin.login.error.password"],
  credentials: messages["admin.login.error.credentials"],
  rateLimit: messages["admin.login.error.rateLimit"],
  disabled: messages["admin.login.error.disabled"],
  unavailable: messages["admin.login.error.unavailable"],
};

const errorCode = (body: unknown): string | null => {
  if (typeof body !== "object" || body === null || !("error" in body)) {
    return null;
  }
  return typeof body.error === "string" ? body.error : null;
};

/**
 * Форма входа администратора. Проверка полей повторяет схему сервера, поэтому явный
 * брак не уходит в сеть; сервер всё равно проверяет всё заново.
 */
export function AdminLogin() {
  const router = useRouter();
  const errorId = useId();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<LoginError | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmitting) {
      return;
    }

    setError(null);
    const parsed = adminLoginSchema.safeParse({ email, password });
    if (!parsed.success) {
      const fields = parsed.error.issues.map((issue) => issue.path[0]);
      setError(fields.includes("email") ? "email" : "password");
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await fetch("/api/admin/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });

      if (response.ok) {
        // Server component перечитает cookie и покажет состояние администратора.
        router.refresh();
        return;
      }

      const body: unknown = await response.json().catch(() => null);
      const code = errorCode(body);
      if (response.status === 400) {
        setError(code === "invalid_email" ? "email" : code === "invalid_password" ? "password" : "unavailable");
      } else if (response.status === 401) {
        setError("credentials");
      } else if (response.status === 429) {
        setError("rateLimit");
      } else if (response.status === 503) {
        setError("disabled");
      } else {
        setError("unavailable");
      }
    } catch {
      setError("unavailable");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <section className={styles.card} data-testid="admin-login" aria-labelledby={`${errorId}-title`}>
      <div className={styles.brand}>
        <span className={styles.brandIcon}>
          <PullUpBarIcon size={22} />
        </span>
        <span>Playgrounds</span>
      </div>

      <h1 id={`${errorId}-title`} className={styles.title}>
        {messages["admin.login.title"]}
      </h1>
      <p className={styles.hint}>{messages["admin.login.hint"]}</p>

      <form className={styles.form} onSubmit={handleSubmit} noValidate aria-busy={isSubmitting}>
        <div className={styles.field}>
          <label className={styles.label} htmlFor={`${errorId}-email`}>
            {messages["admin.login.email"]}
          </label>
          <input
            id={`${errorId}-email`}
            className={styles.input}
            data-testid="admin-email"
            type="email"
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              setError(null);
            }}
            placeholder={messages["admin.login.emailPlaceholder"]}
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            aria-invalid={error === "email"}
            aria-describedby={error !== null ? errorId : undefined}
          />
        </div>

        <div className={styles.field}>
          <label className={styles.label} htmlFor={`${errorId}-password`}>
            {messages["admin.login.password"]}
          </label>
          <div className={styles.passwordRow}>
            <input
              id={`${errorId}-password`}
              className={`${styles.input} ${styles.passwordInput}`}
              data-testid="admin-password"
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
                setError(null);
              }}
              placeholder={messages["admin.login.passwordPlaceholder"]}
              autoComplete="current-password"
              aria-invalid={error === "password"}
              aria-describedby={error !== null ? errorId : undefined}
            />
            <button
              type="button"
              className={styles.showButton}
              aria-pressed={showPassword}
              aria-label={
                showPassword ? messages["admin.login.hide"] : messages["admin.login.show"]
              }
              onClick={() => setShowPassword((current) => !current)}
              data-testid="admin-password-toggle"
            >
              {showPassword ? messages["admin.login.hide"] : messages["admin.login.show"]}
            </button>
          </div>
        </div>

        {error !== null && (
          <p id={errorId} role="alert" className={styles.error} data-testid="admin-error">
            {errorText[error]}
          </p>
        )}

        <button type="submit" className={styles.submit} disabled={isSubmitting} data-testid="admin-submit">
          {messages["admin.login.submit"]}
        </button>
      </form>

      <Link className={styles.back} href="/">
        {messages["admin.login.back"]}
      </Link>
    </section>
  );
}
