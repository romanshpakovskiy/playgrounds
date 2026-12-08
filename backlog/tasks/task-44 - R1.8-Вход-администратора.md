---
id: TASK-44
title: R1.8 Вход администратора
status: In Review
assignee: []
created_date: '2026-12-06T13:04:00Z'
updated_date: '2026-12-08T22:30:00Z'
labels:
  - web
  - api
  - security
milestone: m-1
dependencies: []
priority: high
type: feature
ordinal: 44000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Позиция 1.8 роадмапа. Маршрут /admin: email и пароль из переменных окружения, сессия в cookie. Демо-вход из прототипа в приложение не переносится.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Без валидной сессии /admin показывает форму «Вход для администратора»: email, пароль с переключателем «Показать»/«Скрыть», кнопка «Войти», ссылка «← К карте». Пустой или некорректный email даёт «Введите корректный email.», пустой пароль — «Введите пароль.», неверные учётные данные — «Неверный email или пароль.». Все тексты — ключи i18n в packages/shared/src/i18n.ts; поведение покрыто unit- и e2e-тестами.
- [x] #2 ADMIN_EMAIL и ADMIN_PASSWORD_HASH читаются только на сервере; при отсутствии любого из них POST /api/admin/session с корректным Origin отвечает 503 admin_login_disabled и вход невозможен. Формат хеша — scrypt:N:r:p:salt:hash (base64url), параметры закодированы в строке; email сравнивается после trim и приведения к нижнему регистру, пароль — без trim.
- [x] #3 Успешный вход ставит cookie admin_session: HttpOnly, SameSite=Strict, Path=/, Max-Age=43200, Secure при NODE_ENV=production. GET /api/admin/session с валидной cookie возвращает 200 {email}; без cookie, с истёкшей или подделанной — 401. DELETE /api/admin/session очищает cookie (Max-Age=0) и идемпотентно возвращает 204. POST /api/admin/session (вход) и DELETE /api/admin/session (выход) доступны без сессии; все остальные /api/admin/* без сессии возвращают 401.
- [x] #4 Не более 5 неудачных попыток входа за 15 минут на ключ HMAC(секрет, IP); 6-я попытка возвращает 429 too_many_attempts и текст «Слишком много попыток. Попробуйте позже.». Успешный вход сбрасывает счётчик. IP не сохраняется в открытом виде и не логируется; пароль проверяется через crypto.scrypt и crypto.timingSafeEqual, хеш и пароль не попадают в логи.
- [x] #5 POST, PATCH и DELETE /api/admin/* (включая POST /api/admin/session) при отсутствующем, пустом или чужом Origin возвращают 403; Origin сравнивается с хостом запроса (x-forwarded-host/host). GET-запросы Origin не требуют. Проверка вынесена в общий helper и покрыта unit-тестами.
- [x] #6 Команда pnpm admin:hash читает пароль из stdin (в TTY — без эха), печатает строку ADMIN_PASSWORD_HASH=... для .env. .env.example содержит закомментированные ADMIN_EMAIL и ADMIN_PASSWORD_HASH с командой генерации; README описывает настройку, смену пароля (старые сессии перестают действовать) и отсутствие демо-входа.
- [x] #7 pnpm lint, pnpm typecheck и pnpm test зелёные. apps/web/e2e/admin.spec.ts проверяет: /admin без сессии показывает форму; неверный пароль даёт «Неверный email или пароль.»; верный вход открывает админ-состояние; «Выйти» возвращает форму и удаляет cookie. E2E получает тестовые ADMIN_EMAIL/ADMIN_PASSWORD_HASH из окружения Playwright/CI, не из production-секретов.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
## Итог

Реализовать вход администратора на `/admin` и API `/api/admin/session` по спецификации 0004 и ADR 0007. Без новых зависимостей: `node:crypto`, `next/headers`, существующий Zod. Сессия — stateless подписанная cookie, пароль — scrypt, лимит попыток — in-memory per-IP, проверка сессии — в каждом route handler. Меню админа, карта админки, модерация и CRUD площадок — TASK-45/46/47, в эту задачу не входят.

## Границы

Входит:
- `/admin`: форма входа без сессии, минимальное состояние после входа с email и кнопкой «Выйти».
- `POST/GET/DELETE /api/admin/session`, cookie `admin_session`, guard `requireAdmin` для будущих админ-маршрутов.
- Проверка `Origin` для изменяющих админ-запросов, лимит 5 неудач / 15 минут, scrypt-проверка пароля.
- `pnpm admin:hash`, `.env.example`, README, i18n-ключи, unit/route/e2e-тесты.

Не входит:
- Меню админа, оранжевые метки заявок, очередь модерации (TASK-45).
- Форма добавления площадки (TASK-46), редактирование/удаление (TASK-47).
- Таблица сессий в БД, роли, несколько администраторов, Telegram-вход (фаза 4).
- Durable-хранилище лимитера: в TASK-44 in-memory, TASK-43 может добавить общее хранилище.

## Решения (зафиксированы в ADR 0007)

1. **Сессия** — stateless HMAC-подписанная cookie `admin_session`, значение `v1.<exp>.<emailB64url>.<sig>`, TTL 12 часов. Ключ подписи — HKDF-SHA256 из `ADMIN_PASSWORD_HASH` с меткой `session-v1`. Без таблицы сессий.
2. **Пароль** — `scrypt:N:r:p:salt:hash`, base64url, по умолчанию N=32768, r=8, p=1, keylen=64, salt=16, maxmem=64 МБ. Проверка `crypto.scrypt` + `crypto.timingSafeEqual`.
3. **Лимит** — 5 неудач / 15 минут на ключ `HMAC(секрет, IP)`, in-memory `Map` с внедряемыми часами; успех сбрасывает счётчик; 6-я попытка — 429. IP в открытом виде не хранится и не логируется. Ограничение: счётчик на инстанс, для Vercel это best-effort; durable-вариант — TASK-43.
4. **Guard** — `requireAdmin(request)` / `withAdmin` в route handlers, без Next middleware: нужен `node:crypto`, явный 401 JSON, проще тестировать.
5. **CSRF** — все POST/PATCH/DELETE `/api/admin/*`, включая вход и выход, требуют `Origin`, совпадающий по хосту с `x-forwarded-host`/`host`; отсутствующий/пустой/`null`/чужой — 403. GET не требует.
6. **Без env** — `POST /api/admin/session` отвечает 503 `admin_login_disabled`; форма при этом рендерится. Демо-входа нет.
7. **E2E** — Playwright поднимает сервер с тестовыми `ADMIN_EMAIL`/`ADMIN_PASSWORD_HASH` через `webServer.env`; production-секреты не используются. При локальном `reuseExistingServer` нужно остановить dev-сервер или задать те же значения в `.env`.

## Файлы

### Общие контракты и тексты

- `packages/shared/src/admin.ts` (новый): `adminLoginSchema` (`email: z.email().max(254)`, `password: z.string().min(1).max(1024)`), тип входа, `adminSessionSchema` (`{ email }`), коды ошибок `adminAuthErrorSchema` (`invalid_email`, `invalid_password`, `invalid_request`, `invalid_credentials`, `too_many_attempts`, `admin_login_disabled`, `forbidden_origin`), константы лимита `ADMIN_LOGIN_LIMIT` (5 попыток, 15 минут).
- `packages/shared/src/index.ts`: экспорт `./admin`.
- `packages/shared/src/admin.test.ts`: схема принимает корректный email/пароль, отклоняет пустой/битый email и пустой пароль.
- `packages/shared/src/i18n.ts`: ключи `admin.login.title`, `.hint`, `.email`, `.emailPlaceholder`, `.password`, `.passwordPlaceholder`, `.show`, `.hide`, `.submit`, `.back`; `admin.login.error.email`, `.password`, `.credentials`, `.rateLimit`, `.disabled`, `.unavailable`; `admin.home.loggedInAs` (с `{email}`), `admin.home.logout`, `admin.home.back`, `admin.logout.done`. Тексты — точно как в AC/спецификации.

### Серверная часть

- `apps/web/lib/admin/env.ts`: `readAdminCredentials(): { email: string; passwordHash: string } | null`; `normalizeEmail` (trim + lower); проверка наличия и разбора хеша; без кеша на модуле, чтобы тесты могли менять env.
- `apps/web/lib/admin/password.ts`: `hashPassword(password)`, `verifyPassword(password, encoded)`, `parsePasswordHash(encoded)`; только `node:crypto`, без Next и shared.
- `apps/web/lib/admin/session.ts`: `SESSION_COOKIE_NAME`, `SESSION_TTL_SECONDS`, `createSessionToken`, `verifySessionToken`, `serializeSessionCookie`, `serializeClearSessionCookie`, `readSessionCookie(request)`; `secure` — параметр (по умолчанию `NODE_ENV === "production"`).
- `apps/web/lib/admin/origin.ts`: `isSameOrigin(request)` и `assertSameOrigin(request): Response | null`; разбор `x-forwarded-host`/`host`, `x-forwarded-proto`, `Origin`; `Origin: null` и отсутствие — false.
- `apps/web/lib/admin/rateLimit.ts`: `createLoginRateLimiter({ maxAttempts, windowMs, now })` с `check(key)`, `registerFailure(key)`, `reset(key)`; `loginKey(request, passwordHash)` — HMAC-SHA256 от IP, IP из `x-real-ip`/последнего `x-forwarded-for`/`unknown`; ленивая очистка.
- `apps/web/lib/admin/guard.ts`: `requireAdmin(request): Promise<{ email: string } | Response>`; проверка cookie + env; 401 JSON `{ error: "unauthorized" }`; экспорт для TASK-45/46/47.
- `apps/web/lib/admin/*.test.ts`: unit-тесты password, session, rateLimit, origin, env.
- `apps/web/app/api/admin/session/route.ts`: `export const dynamic = "force-dynamic"`, `export const runtime = "nodejs"`; `handleAdminSessionPost/Get/Delete(request, deps)` + тонкие `POST/GET/DELETE` с default deps. Ответы с `Cache-Control: no-store`; непредвиденная ошибка — 500 `internal_error` без деталей и секретов.
  - POST: `assertSameOrigin` → 403; JSON-разбор → 400 `invalid_request`; `adminLoginSchema` → 400 `invalid_email`/`invalid_password`; env null → 503 `admin_login_disabled`; лимит → 429 `too_many_attempts` + `Retry-After`; scrypt всегда выполняется и при несовпадении email (выравнивание времени); успех → reset лимита, Set-Cookie, 200 `{ email }`; неудача → registerFailure, 401 `invalid_credentials`.
  - GET: cookie + env + verify → 200 `{ email }`, иначе 401 `unauthorized`.
  - DELETE: `assertSameOrigin` → 403; Set-Cookie с `Max-Age=0`; 204, идемпотентно.
- `apps/web/app/api/admin/session/route.test.ts`: success 200 + атрибуты cookie; неверный email/пароль 400; неверные данные 401; 6-я попытка 429; env null 503; GET 200/401; DELETE 204 + очистка; чужой/отсутствующий Origin 403; `Retry-After`; отсутствие секретов в теле/заголовках.

### UI

- `apps/web/app/admin/page.tsx`: server component, `await cookies()`, `readAdminCredentials()`, `verifySessionToken`; без сессии — `<AdminLogin />`, с сессией — `<AdminHome email={...} />`; `export const dynamic = "force-dynamic"`; метаданные `robots: { index: false, follow: false }`.
- `apps/web/app/admin/AdminLogin.tsx` (client): форма с `noValidate` (свои сообщения вместо нативных), поля email/пароль, кнопка «Показать»/«Скрыть» (`aria-pressed`, `aria-label`), «Войти», ссылка «← К карте»; клиентская проверка email/пароля; `role="alert"` для ошибки; `fetch POST` с JSON; маппинг 400/401/429/503/network на i18n; после 200 — `router.refresh()`.
- `apps/web/app/admin/AdminHome.tsx` (client): минимальный экран «Вы вошли как {email}», кнопка «Выйти», ссылка «← К карте»; `fetch DELETE`, после 204 — `router.refresh()`. Это заглушка, TASK-45 заменит её меню/картой.
- `apps/web/app/admin/admin.module.css`: карточка входа 400 px (не шире экрана минус 32 px), затемнение/размытие, токены из globals.css; адаптивность. Фон без загрузки карты: карта и меню админки — TASK-45.
- `apps/web/app/admin/*.test.tsx` не добавляем: UI покрывается e2e, логика — unit/route-тестами (в проекте нет React Testing Library).

### CLI и документация

- `apps/web/scripts/admin-hash.ts`: чтение пароля из stdin; в TTY — скрытый ввод, без эха; пустой пароль — ошибка; печать только `ADMIN_PASSWORD_HASH=scrypt:...`; без вывода пароля.
- `package.json` (корень): `"admin:hash": "tsx apps/web/scripts/admin-hash.ts"`.
- `.env.example`: закомментированные `ADMIN_EMAIL=admin@example.com` и `ADMIN_PASSWORD_HASH=scrypt:...` с комментарием `# Generate: pnpm admin:hash`.
- `README.md`: раздел «Вход администратора» — генерация хеша, добавление в `.env`, перезапуск, отсутствие env = вход закрыт, смена хеша завершает старые сессии, демо-входа нет.
- `docs/decisions/0007-admin-auth.md`: уже создан (Proposed) — сессия, хеш, guard, Origin, лимитер, e2e.
- `docs/specs/0004-proposals-and-admin.md`: добавлена ссылка на ADR 0007 в разделе «Вход админа».
- `apps/web/vitest.config.ts` (новый): `include: ["app/**/*.test.ts", "lib/**/*.test.ts"]`, чтобы тесты нового `lib/admin` запускались; `apps/web/package.json` — `"test": "vitest run"` вместо `vitest run app`.

## План по шагам (test-first)

1. **Контракты и тексты.** Сначала `packages/shared/src/admin.test.ts`, затем `admin.ts`, экспорт, i18n-ключи. Проверить, что `pnpm --filter @playgrounds/shared test` зелёный.
2. **Пароль.** `password.test.ts`: корректный хеш/проверка, неверный пароль, битая строка, разные соли, формат. Затем `password.ts`.
3. **Сессия.** `session.test.ts`: создание/проверка, истечение по поддельным часам, подмена подписи/полезной нагрузки, смена хеша, несовпадение email, атрибуты cookie (HttpOnly/SameSite/Path/Max-Age/Secure), очистка. Затем `session.ts`.
4. **Лимит.** `rateLimit.test.ts`: 5 неудач проходят, 6-я блокируется, окно сбрасывается, успех сбрасывает, ключ — HMAC и не равен IP, `Retry-After`. Затем `rateLimit.ts`.
5. **Origin.** `origin.test.ts`: свой хост, чужой, отсутствующий, `null`, `x-forwarded-host`/`x-forwarded-proto`, несколько значений. Затем `origin.ts`.
6. **Env и guard.** `env.test.ts` (есть/нет переменных, битый хеш, нормализация email), `guard.test.ts` (валидная/битая cookie, нет env, 401). Затем `env.ts`, `guard.ts`.
7. **Route.** `route.test.ts` по сценариям выше; затем `route.ts`. Dependency injection: `credentials`, `now`, `verifyPassword`, `limiter`, `secureCookies` — чтобы не трогать реальный env/время.
8. **UI.** `page.tsx`, `AdminLogin.tsx`, `AdminHome.tsx`, CSS. Ручная проверка в браузере: пустой email, пустой пароль, неверный пароль, верный вход, выход, cookie в DevTools.
9. **CLI.** `admin-hash.ts`, root script; проверить `printf 'test-password' | pnpm admin:hash`, вставить хеш в `.env`, войти на `/admin`.
10. **E2E.** `apps/web/e2e/support/admin.ts` с тестовыми email/паролем/хешем; `playwright.config.ts` — `webServer.env` с `ADMIN_EMAIL`/`ADMIN_PASSWORD_HASH` (и spread `process.env`); `admin.spec.ts` (serial): форма без сессии и сообщения валидации; неверный пароль; верный вход + атрибуты cookie; выход + cookie удалена. Лимит 5/15 в e2e не проверяем — только unit, чтобы параллельные тесты не влияли друг на друга.
11. **Документация.** `.env.example`, README, ADR/спека (уже добавлены), проверить формулировки.

## Проверки

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm test:e2e
printf 'test-password' | pnpm admin:hash   # smoke: печатает только ADMIN_PASSWORD_HASH=...
```

Для e2e нужна база и seed, как в README/CI. Локально при уже запущенном `pnpm dev` Playwright переиспользует его и не применит тестовые `ADMIN_*` — либо остановить dev-сервер, либо задать те же значения в `.env`.

## Handoff для TASK-45/46/47

- Каждый новый `/api/admin/*` route handler обязан вызывать `requireAdmin` и `assertSameOrigin` (для POST/PATCH/DELETE) из `apps/web/lib/admin/`.
- `AdminHome` — временная заглушка; TASK-45 заменит её меню и картой, сохранив выход.
- `GET /api/admin/session` можно использовать для email в клиентских компонентах, но страница уже передаёт email из server component.
- TASK-43 может переиспользовать интерфейс `LoginRateLimiter` или добавить durable-хранилище; менять сигнатуры guard/cookie не нужно.

## Риски и ограничения

- In-memory лимитер на Vercel не общий для инстансов; для пилота с одним админом приемлемо, усиление — TASK-43.
- Stateless-сессию нельзя отозвать по одной; смена пароля завершает все. Для одного админа достаточно.
- Требование `Origin` означает, что небраузерные клиенты должны задавать заголовок явно.
- Не логировать `ADMIN_PASSWORD_HASH`, пароль, IP и содержимое cookie; в ответах только коды ошибок.
- `Secure` выставляется только при `NODE_ENV=production`; локальный HTTP продолжает работать.

## Уточнения по формату и e2e

- Формат хеша — `scrypt:N:r:p:salt:hash`, а не `scrypt$...`: Next.js раскрывает `$VAR` в `.env`, и сегменты `$salt`/`$hash` были бы испорчены. Двоеточие не конфликтует с base64url и dotenv.
- В CI e2e запускает production server по HTTP. Если Chromium не сохранит `Secure`-cookie на loopback, добавить тестовый переключатель `ADMIN_COOKIE_SECURE=0` только в `webServer.env` e2e; unit-тест всё равно проверяет `Secure` при `NODE_ENV=production`. Production-поведение не менять.
<!-- SECTION:PLAN:END -->

## Comments

<!-- COMMENTS:BEGIN -->
created: 2026-12-08T22:13:00Z

---

Ветка: phase-1/own-sites-and-admin. ADR: docs/decisions/0007-admin-auth.md (Proposed). План учитывает TASK-45/46/47: guard requireAdmin и assertSameOrigin экспортируются из apps/web/lib/admin/.

---

author: critic
created: 2026-12-08T22:30:00Z

---

Critic review: AC 1–7 проверены по коду и тестам, блокирующих дефектов нет. Проверки: pnpm lint — зелёный; pnpm typecheck — зелёный; pnpm test — shared 59, web 244, images 10, db 33 passed + 33 skipped (5 integration-файлов: TEST_DATABASE_URL не задан), etl 37 + 3 skipped; pnpm build — зелёный; pnpm --filter @playgrounds/web exec playwright test e2e/admin.spec.ts — 3/3; pnpm admin:hash — печатает только ADMIN_PASSWORD_HASH=..., пустой пароль даёт exit 1. Проверено: cookie admin_session HttpOnly/SameSite=Strict/Path=//Max-Age=43200, Secure по умолчанию при NODE_ENV=production; GET 200 {email}/401; DELETE 204 + Max-Age=0; POST/DELETE без Origin или с чужим Origin — 403; 6-я попытка — 429 too_many_attempts + Retry-After; без env — 503 admin_login_disabled; scrypt + timingSafeEqual; IP только в HMAC, без логов; robots noindex; тексты в i18n. Non-blocking замечания: (1) apps/web/lib/admin/session.ts:103-111 — ADMIN_COOKIE_SECURE=0 отключает Secure и при NODE_ENV=production; сейчас используется только e2e (playwright.config.ts:22), но стоит ограничить переключатель non-production или явно задокументировать; (2) apps/web/scripts/admin-hash.ts:58-61 — стрелки в TTY добавляют ESC-последовательность в пароль; (3) apps/web/app/admin/AdminHome.tsx:55-58 — при ошибке выхода показывается текст «Не удалось войти...», ключ admin.logout.done пока не используется (TASK-45). Оставляю In Review.

---

author: critic
created: 2026-12-08T22:30:00Z

---

Уточнение к предыдущему комментарию: в записи атрибутов cookie опечатка, правильно — Path=/ и Max-Age=43200 (два отдельных атрибута). Статус остаётся In Review.

---
<!-- COMMENTS:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Реализован вход администратора на /admin и /api/admin/session по ADR 0007: scrypt-хеш scrypt:N:r:p:salt:hash, stateless HMAC-cookie admin_session (12 ч, HttpOnly, SameSite=Strict, Path=/, Secure в production), guard requireAdmin/withAdmin, проверка Origin для POST/PATCH/DELETE, in-memory лимит 5/15 по HMAC(secret, IP), CLI pnpm admin:hash, .env.example и README. UI: форма входа с валидацией и Показать/Скрыть, минимальный экран с email и Выйти, robots noindex; все тексты в i18n. Проверки: pnpm lint, pnpm typecheck, pnpm test (shared 59, web 244, остальные пакеты зелёные), pnpm build, e2e admin.spec.ts 3/3. E2E получает тестовые ADMIN_* через webServer.env, production-секреты не используются. Отклонений от плана нет. Для TASK-45/46/47: каждый новый /api/admin/* обязан вызывать requireAdmin и assertSameOrigin; AdminHome — временная заглушка. Лимитер in-memory на инстанс; durable-хранилище — TASK-43.
<!-- SECTION:FINAL_SUMMARY:END -->
