import { describe, expect, it } from "vitest";

import {
  ADMIN_LOGIN_LIMIT,
  adminAuthErrorSchema,
  adminLoginSchema,
  adminModerationErrorSchema,
  adminProposalDecisionSchema,
  adminProposalsQuerySchema,
  adminProposalsResponseSchema,
  adminProposalDecisionResponseSchema,
  adminQueueCount,
  adminSessionSchema,
  adminSiteCreatedSchema,
  adminSiteErrorSchema,
  adminSiteErrorsSchema,
  adminSitePhotoActionSchema,
} from "./admin";
import { formatMessage, messages, pluralFormRu } from "./i18n";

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

describe("adminProposalsQuerySchema", () => {
  it("reads the moderation queue of pending proposals by default", () => {
    expect(adminProposalsQuerySchema.parse({ status: undefined })).toEqual({ status: "pending" });
    expect(adminProposalsQuerySchema.parse({})).toEqual({ status: "pending" });
    expect(adminProposalsQuerySchema.parse({ status: "pending" })).toEqual({ status: "pending" });
    expect(adminProposalsQuerySchema.parse({ status: "approved" })).toEqual({ status: "approved" });
  });

  it("rejects an unknown status and foreign fields", () => {
    expect(() => adminProposalsQuerySchema.parse({ status: "done" })).toThrow();
    expect(() => adminProposalsQuerySchema.parse({ status: "pending", limit: 10 })).toThrow();
    expect(() => adminProposalsQuerySchema.parse(null)).toThrow();
  });
});

describe("adminProposalsResponseSchema", () => {
  it("describes the queue: proposals with every field of the shared schema", () => {
    const proposal = {
      id: "123e4567-e89b-42d3-a456-426614174000",
      name: "Турники у школы",
      description: null,
      address: "ул. Школьная, 21",
      location: { lon: 27.57, lat: 53.905 },
      equipment: ["pull_up_bar"],
      photoId: null,
      status: "pending",
      createdAt: "2026-12-09T12:00:00.000Z",
      decidedAt: null,
      siteId: null,
    };

    expect(adminProposalsResponseSchema.parse({ proposals: [proposal] })).toEqual({
      proposals: [{ ...proposal, createdAt: new Date("2026-12-09T12:00:00.000Z") }],
    });
    expect(() =>
      adminProposalsResponseSchema.parse({ proposals: [{ ...proposal, status: "done" }] }),
    ).toThrow();
    // Ответ строгий: постороннее поле — не наш контракт.
    expect(() => adminProposalsResponseSchema.parse({ proposals: [], total: 0 })).toThrow();
  });
});

describe("adminProposalDecisionSchema", () => {
  it("accepts exactly one of the two decisions", () => {
    expect(adminProposalDecisionSchema.parse({ decision: "approve" })).toEqual({
      decision: "approve",
    });
    expect(adminProposalDecisionSchema.parse({ decision: "reject" })).toEqual({
      decision: "reject",
    });
  });

  it("rejects any other body", () => {
    for (const body of [
      { decision: "delete" },
      { decision: "approve", reason: "дубль" },
      { decision: "" },
      {},
      null,
    ]) {
      expect(() => adminProposalDecisionSchema.parse(body), JSON.stringify(body)).toThrow();
    }
  });
});

describe("adminProposalDecisionResponseSchema", () => {
  it("returns the proposal after the decision", () => {
    const proposal = {
      id: "123e4567-e89b-42d3-a456-426614174000",
      name: "Турники у школы",
      description: null,
      address: null,
      location: { lon: 27.57, lat: 53.905 },
      equipment: [],
      photoId: null,
      status: "approved",
      createdAt: "2026-12-09T12:00:00.000Z",
      decidedAt: "2026-12-09T12:01:00.000Z",
      siteId: "223e4567-e89b-42d3-a456-426614174000",
    };

    expect(adminProposalDecisionResponseSchema.parse({ proposal })).toEqual({
      proposal: {
        ...proposal,
        createdAt: new Date("2026-12-09T12:00:00.000Z"),
        decidedAt: new Date("2026-12-09T12:01:00.000Z"),
      },
    });
    expect(() => adminProposalDecisionResponseSchema.parse({ proposal: null })).toThrow();
  });
});

describe("adminModerationErrorSchema", () => {
  it("lists every error code of the moderation API", () => {
    for (const code of [
      "unauthorized",
      "forbidden_origin",
      "invalid_request",
      "proposal_not_found",
      "proposal_already_decided",
      "database_unavailable",
    ] as const) {
      expect(adminModerationErrorSchema.parse(code)).toBe(code);
    }
    expect(() => adminModerationErrorSchema.parse("invalid_credentials")).toThrow();
  });
});

describe("adminSiteCreatedSchema", () => {
  it("describes the site created by POST /api/admin/sites, in the shared summary form", () => {
    const site = {
      id: "123e4567-e89b-42d3-a456-426614174000",
      externalId: null,
      city: "minsk",
      name: "Турники у школы",
      location: { lon: 27.57, lat: 53.905 },
      equipment: ["pull_up_bar"],
      description: "Два турника и брусья.",
      address: "ул. Школьная, 21",
      photoId: null,
      source: "user",
    };

    expect(adminSiteCreatedSchema.parse({ site })).toEqual({ site });
    expect(() => adminSiteCreatedSchema.parse({ site: null })).toThrow();
    expect(() => adminSiteCreatedSchema.parse({ site: { ...site, source: "imported" } })).toThrow();
    // Ответ строгий: постороннее поле — не наш контракт.
    expect(() => adminSiteCreatedSchema.parse({ site, created: true })).toThrow();
  });
});

describe("adminSiteErrorsSchema", () => {
  it("describes the refused input with the same field errors as the public form", () => {
    const body = {
      error: "invalid_site",
      errors: [
        { field: "name", reason: "required", message: "The name is required." },
        { field: "location", reason: "outside_city", message: "The point is outside the pilot city." },
      ],
    };

    expect(adminSiteErrorsSchema.parse(body)).toEqual(body);
    // Код ошибки — только про площадку; ошибки полей — из общей схемы.
    expect(() => adminSiteErrorsSchema.parse({ ...body, error: "invalid_proposal" })).toThrow();
    expect(() =>
      adminSiteErrorsSchema.parse({
        error: "invalid_site",
        errors: [{ field: "name", reason: "honeypot", message: "x" }],
      }),
    ).toThrow();
    expect(() => adminSiteErrorsSchema.parse({ error: "invalid_site", errors: [] })).toThrow();
  });
});

describe("adminSiteErrorSchema", () => {
  it("lists every error code of the direct site creation API", () => {
    for (const code of [
      "unauthorized",
      "forbidden_origin",
      "invalid_request",
      "invalid_site",
      "database_unavailable",
      "internal_error",
    ] as const) {
      expect(adminSiteErrorSchema.parse(code)).toBe(code);
    }
    expect(() => adminSiteErrorSchema.parse("invalid_proposal")).toThrow();
  });
});

describe("adminSitePhotoActionSchema", () => {
  it("accepts exactly the two explicit photo actions of a site patch", () => {
    expect(adminSitePhotoActionSchema.parse("keep")).toBe("keep");
    expect(adminSitePhotoActionSchema.parse("remove")).toBe("remove");
    // Замена — не значение поля: её означает сам файл photo в multipart-форме.
    expect(() => adminSitePhotoActionSchema.parse("replace")).toThrow();
    expect(() => adminSitePhotoActionSchema.parse("")).toThrow();
  });
});

describe("pluralFormRu", () => {
  it("tells the Russian plural forms apart", () => {
    const expected: [number, "one" | "few" | "many"][] = [
      [0, "many"],
      [1, "one"],
      [2, "few"],
      [3, "few"],
      [4, "few"],
      [5, "many"],
      [11, "many"],
      [12, "many"],
      [14, "many"],
      [21, "one"],
      [22, "few"],
      [101, "one"],
      [111, "many"],
      [112, "many"],
    ];
    for (const [count, form] of expected) {
      expect(pluralFormRu(count), String(count)).toBe(form);
    }
  });
});

describe("adminQueueCount", () => {
  it("writes the queue subheader of the specification in every Russian form", () => {
    expect(adminQueueCount(1)).toBe("1 площадка ждёт решения");
    expect(adminQueueCount(2)).toBe("2 площадки ждут решения");
    expect(adminQueueCount(5)).toBe("5 площадок ждут решения");
    expect(adminQueueCount(21)).toBe("21 площадка ждёт решения");
  });
});

describe("admin moderation i18n", () => {
  it("provides every user-facing string of the moderation UI", () => {
    for (const key of [
      "admin.menu.title",
      "admin.menu.addSite",
      "admin.menu.moderation",
      "admin.menu.logoutError",
      "admin.queue.title",
      "admin.queue.close",
      "admin.queue.count.one",
      "admin.queue.count.few",
      "admin.queue.count.many",
      "admin.queue.emptyCount",
      "admin.queue.empty",
      "admin.map.adminChip",
      "admin.map.menu",
      "admin.map.proposalPin",
      "admin.review.reject",
      "admin.review.approve",
      "admin.review.noPhoto",
      "admin.review.photoCaption",
      "admin.review.photoAlt",
      "admin.review.statusChip",
      "admin.review.source",
      "admin.review.approved",
      "admin.review.rejected",
      "admin.review.alreadyDecided",
      "admin.review.error",
      "admin.review.duplicate",
    ] as const) {
      expect(messages[key].length, key).toBeGreaterThan(0);
    }
  });

  it("writes the moderation texts in Russian exactly as the specification does", () => {
    expect(messages["admin.queue.title"]).toBe("На модерации");
    expect(messages["admin.queue.close"]).toBe("Закрыть список");
    expect(messages["admin.queue.emptyCount"]).toBe("Очередь пуста");
    expect(messages["admin.queue.empty"]).toBe("Новых заявок нет. Все площадки проверены.");
    expect(messages["admin.map.adminChip"]).toBe("Админ");
    expect(messages["admin.review.reject"]).toBe("Отклонить");
    expect(messages["admin.review.approve"]).toBe("Одобрить");
    expect(messages["admin.review.noPhoto"]).toBe("Пользователь не приложил фото");
    expect(messages["admin.review.photoCaption"]).toBe("Фото от пользователя");
    expect(messages["admin.review.statusChip"]).toBe("На модерации");
    expect(messages["admin.review.source"]).toBe("Заявка посетителя");
  });

  it("keeps the messages with parameters substitutable", () => {
    expect(formatMessage("admin.map.proposalPin", { name: "Турники у школы" })).toBe(
      "Турники у школы — на модерации",
    );
    expect(formatMessage("admin.review.approved", { name: "Турники у школы" })).toBe(
      "Площадка «Турники у школы» опубликована",
    );
    expect(formatMessage("admin.review.rejected", { name: "Турники у школы" })).toBe(
      "Заявка «Турники у школы» отклонена",
    );
    expect(formatMessage("admin.review.duplicate", { name: "Школа", meters: 32 })).toBe(
      "Рядом уже есть площадка: «Школа» — 32 м. Возможно, это дубль.",
    );
    for (const key of [
      "admin.queue.count.one",
      "admin.queue.count.few",
      "admin.queue.count.many",
    ] as const) {
      expect(formatMessage(key, { count: 7 }), key).not.toContain("{count}");
    }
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
      "admin.home.logout",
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
      "admin.home.logout",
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

  it("keeps the exact texts of the admin add-site form from the specification", () => {
    expect(messages["admin.sites.formTitle"]).toBe("Добавить площадку");
    expect(messages["admin.sites.formHint"]).toBe("Площадка сразу появится на карте, без модерации.");
    expect(messages["admin.sites.formSubmit"]).toBe("Добавить на карту");
    expect(messages["admin.sites.done"]).toBe("Площадка добавлена на карту");
  });

  it("keeps the exact texts of the admin edit and delete flow from the specification", () => {
    expect(messages["admin.sites.edit"]).toBe("Редактировать");
    expect(messages["admin.sites.editTitle"]).toBe("Редактировать площадку");
    expect(messages["admin.sites.editHint"]).toBe("Изменения сразу появятся у всех пользователей.");
    expect(messages["admin.sites.save"]).toBe("Сохранить");
    expect(messages["admin.sites.saved"]).toBe("Изменения сохранены");
    expect(messages["admin.sites.movePoint"]).toBe("Переместить точку на карте");
    expect(messages["admin.sites.delete"]).toBe("Удалить");
    expect(messages["admin.sites.deleteConfirm"]).toBe("Удалить площадку с карты навсегда?");
    expect(messages["admin.sites.deleteCancel"]).toBe("Отмена");
    expect(messages["admin.sites.deleteDone"]).toBe("Площадка удалена");
    // Превью существующего фото — подписи админского режима, не из прототипа.
    expect(messages["admin.sites.currentPhoto"]).toBe("Текущее фото");
    expect(messages["admin.sites.replacePhoto"]).toBe("Загрузить другое");
  });
});
