import { describe, expect, it } from "vitest";

import {
  ADMIN_LOGIN_LIMIT,
  adminAuthErrorSchema,
  adminLoginSchema,
  adminSessionSchema,
} from "./admin";
import { formatMessage, messages } from "./i18n";

describe("adminLoginSchema", () => {
  it("accepts an email and a password and trims the email", () => {
    expect(
      adminLoginSchema.parse({ email: "  Admin@Example.COM  ", password: " secret " }),
    ).toEqual({
      email: "Admin@Example.COM",
      password: " secret ",
    });
  });

  it("keeps the password exactly as entered, spaces included", () => {
    expect(adminLoginSchema.parse({ email: "admin@example.com", password: "  pass  " }).password).toBe(
      "  pass  ",
    );
  });

  it("rejects an empty or malformed email", () => {
    for (const email of ["", "   ", "admin", "admin@", "@example.com", "admin@example"]) {
      expect(() => adminLoginSchema.parse({ email, password: "secret" }), email).toThrow();
    }
  });

  it("rejects an empty password and a password over the limit", () => {
    expect(() => adminLoginSchema.parse({ email: "admin@example.com", password: "" })).toThrow();
    expect(() =>
      adminLoginSchema.parse({ email: "admin@example.com", password: "x".repeat(1025) }),
    ).toThrow();
    expect(() =>
      adminLoginSchema.parse({ email: "admin@example.com", password: "x".repeat(1024) }),
    ).not.toThrow();
  });

  it("rejects foreign fields and non-object bodies", () => {
    expect(() =>
      adminLoginSchema.parse({ email: "admin@example.com", password: "secret", role: "admin" }),
    ).toThrow();
    expect(() => adminLoginSchema.parse(null)).toThrow();
  });
});

describe("adminSessionSchema", () => {
  it("describes the email returned by GET /api/admin/session", () => {
    expect(adminSessionSchema.parse({ email: "admin@example.com" })).toEqual({
      email: "admin@example.com",
    });
    expect(() => adminSessionSchema.parse({ email: "admin" })).toThrow();
    expect(() => adminSessionSchema.parse({ email: "admin@example.com", role: "admin" })).toThrow();
  });
});

describe("adminAuthErrorSchema", () => {
  it("lists every error code of the admin session API", () => {
    for (const code of [
      "invalid_email",
      "invalid_password",
      "invalid_request",
      "invalid_credentials",
      "too_many_attempts",
      "admin_login_disabled",
      "forbidden_origin",
    ] as const) {
      expect(adminAuthErrorSchema.parse(code)).toBe(code);
    }
    expect(() => adminAuthErrorSchema.parse("unauthorized")).toThrow();
  });
});

describe("ADMIN_LOGIN_LIMIT", () => {
  it("allows five failures in a fifteen minute window", () => {
    expect(ADMIN_LOGIN_LIMIT).toEqual({ maxAttempts: 5, windowMs: 15 * 60 * 1000 });
  });
});

describe("admin i18n", () => {
  it("provides every user-facing string of the admin login", () => {
    for (const key of [
      "admin.login.title",
      "admin.login.hint",
      "admin.login.email",
      "admin.login.emailPlaceholder",
      "admin.login.password",
      "admin.login.passwordPlaceholder",
      "admin.login.show",
      "admin.login.hide",
      "admin.login.submit",
      "admin.login.back",
      "admin.login.error.email",
      "admin.login.error.password",
      "admin.login.error.credentials",
      "admin.login.error.rateLimit",
      "admin.login.error.disabled",
      "admin.login.error.unavailable",
      "admin.home.loggedInAs",
      "admin.home.logout",
      "admin.home.back",
      "admin.logout.done",
    ] as const) {
      expect(messages[key].length, key).toBeGreaterThan(0);
    }
  });

  it("writes the Russian admin texts in Russian", () => {
    for (const key of [
      "admin.login.title",
      "admin.login.hint",
      "admin.login.password",
      "admin.login.show",
      "admin.login.hide",
      "admin.login.submit",
      "admin.login.back",
      "admin.login.error.email",
      "admin.login.error.password",
      "admin.login.error.credentials",
      "admin.login.error.rateLimit",
      "admin.login.error.disabled",
      "admin.login.error.unavailable",
      "admin.home.loggedInAs",
      "admin.home.logout",
      "admin.home.back",
      "admin.logout.done",
    ] as const) {
      expect(messages[key], key).toMatch(/[а-яё]/i);
    }
  });

  it("keeps the exact validation messages from the specification", () => {
    expect(messages["admin.login.title"]).toBe("Вход для администратора");
    expect(messages["admin.login.error.email"]).toBe("Введите корректный email.");
    expect(messages["admin.login.error.password"]).toBe("Введите пароль.");
    expect(messages["admin.login.error.credentials"]).toBe("Неверный email или пароль.");
    expect(messages["admin.login.error.rateLimit"]).toBe(
      "Слишком много попыток. Попробуйте позже.",
    );
  });

  it("substitutes the administrator email into the authenticated greeting", () => {
    expect(formatMessage("admin.home.loggedInAs", { email: "admin@example.com" })).toBe(
      "Вы вошли как admin@example.com",
    );
  });
});
