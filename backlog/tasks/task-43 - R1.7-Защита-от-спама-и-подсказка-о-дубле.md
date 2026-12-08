---
id: TASK-43
title: R1.7 Защита от спама и подсказка о дубле
status: In Review
assignee: []
created_date: '2026-12-06T13:04:00Z'
updated_date: '2026-12-08T23:48:00Z'
labels:
  - api
  - web
milestone: m-1
dependencies:
  - TASK-42
priority: medium
type: feature
ordinal: 43000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Позиция 1.7 роадмапа (автопроверка заявок). Форма открыта без входа, поэтому базовая защита нужна с первого дня.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Точка за пределами города пилота отклоняется с пояснением — на клиенте и на сервере; границы берутся из общей константы CITIES.minsk.bbox
- [x] #2 Скрытое поле-ловушка и заполнение быстрее 3 секунд отклоняются без записи в базе и без обработки фото; ответ совпадает с успешным (201 и id)
- [x] #3 Не более 5 заявок в час с одного адреса: лимит считается по ключу с секретом, IP в базе и логах не сохраняется; превышение даёт 429 с Retry-After
- [x] #4 Если точка ближе 50 метров к существующей площадке, посетителю в форме показываются название и расстояние до возможного дубля, и подсказка не блокирует отправку; общий запрос и правило 50 м переданы в TASK-45 для окна заявки администратора
- [x] #5 Правила покрыты unit- и интеграционными тестами; pnpm lint, pnpm typecheck, pnpm test зелёные
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Контракты и i18n (packages/shared, тесты сначала): добавить `isWithinPilotCity` в `cities.ts` (общий `CITIES.minsk.bbox`, границы включительно), `PROPOSAL_RULES` (5 заявок, 1 час, 3000 мс, 50 м, имена полей `website`/`elapsedMs`) и `outside_city` в `proposalFieldReasonSchema` в `proposals.ts`; схему ответа `GET /api/sites` — в `sites.ts`; тексты `form.error.outside_city` и `form.duplicateHint` — в `i18n.ts`. Unit-тесты: точки внутри/на границе/снаружи, код причины, ключи i18n.

2. Durable-лимит (packages/db, тесты): таблица `proposal_rate_limits` (`key` text pk, `window_started_at` timestamptz, `count` integer, индекс по времени) в `schema.ts`; миграция через `pnpm db:generate` (не править 0000/0001). Запрос `consumeProposalRateLimit(executor, key, {now, limit, windowMs})` в `queries/`: атомарный `INSERT ... ON CONFLICT DO UPDATE`, сброс окна старше часа, ленивое удаление просроченных строк, возврат `{allowed, retryAfterSeconds}`. Интеграционный тест на `TEST_DATABASE_URL`: 5 разрешены, 6-я нет, новое окно после часа, параллельные вызовы не превышают лимит, IP-колонки нет. Экспорт из `packages/db/src/index.ts`.

3. Маршрут POST /api/proposals (apps/web/api): вынести `clientIp` в общий web-модуль (admin-лимитер продолжает работать), добавить HMAC-ключ `HMAC(PROPOSAL_RATE_LIMIT_SECRET, IP)`; читать секрет лениво: в production без него — 503, в development/test — фиксированный тестовый секрет. Расширить зависимости маршрута (`now`, `limiter`, `newId`). Порядок: content-length → formData → siteInputSchema → ловушка/время (fake 201 `{id}` без фото, БД и лимитера) → `isWithinPilotCity` (400, location/outside_city) → лимит (429 + Retry-After) → фото → сохранение. Обновить route-тесты: fake success не пишет и не обрабатывает фото; границы; 5/6; 429 с Retry-After; отсутствие секрета в production.

4. Клиент (apps/web): `sendProposal` принимает `elapsedMs` и `website`, проверяет `isWithinPilotCity` до сети и кладёт служебные поля в FormData; helper `findNearbyDuplicate(location, fetch)` дергает существующий `GET /api/sites?radius=50&limit=1` и валидирует ответ. В `ProposalForm`: скрытый input `website` (вне потока, `tabIndex=-1`, `aria-hidden`), метка времени открытия формы, клиентская ошибка `outside_city` у точки с блокировкой отправки, эффект запроса дубля с отменой при смене точки/закрытии и неблокирующая подсказка с названием и расстоянием; стили и `data-testid` для e2e. Unit-тесты lib: тело запроса, границы, разбор ответа о дубле, недоступность API не мешает отправке.

5. E2E и проверки: в `apps/web/e2e/proposals.spec.ts` реальная отправка ждёт больше 3 секунд от открытия формы; тест подсказки о дубле через подмену ответа `/api/sites` (подсказка видна и не блокирует отправку). В `playwright.config.ts` передать тестовый `PROPOSAL_RATE_LIMIT_SECRET` (как `ADMIN_*`). Обновить `.env.example`, README и `docs/runbook.md` (новая переменная, миграция, fail closed). Проверки: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:e2e`; лист приёмки TASK-43; In Review. Решения — ADR 0008.
<!-- SECTION:PLAN:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: architect
created: 2026-12-08T23:26:00Z

---

Ветка: `phase-1/task-43-spam-and-duplicates`.

Решения (ADR 0008, `docs/decisions/0008-public-proposal-spam-protection.md`):
1. Границы города — общий `CITIES.minsk.bbox` из `packages/shared` и `isWithinPilotCity`; клиент блокирует отправку, сервер отвечает 400 `location/outside_city`. Полигон не вводим.
2. Антибот — скрытое поле `website` и `elapsedMs` от открытия формы; проверка после разбора `data`, до фото и БД. Срабатывание даёт fake 201 с uuid, без записи, обработки фото и лимитера.
3. Лимит — durable-таблица `proposal_rate_limits` (key HMAC от `PROPOSAL_RATE_LIMIT_SECRET`, окно час, count), атомарный upsert; 5 в час, 6-я — 429 + `Retry-After`. In-memory лимитер TASK-44 не переиспользуем: на Vercel он не общий. IP не хранится и не логируется. В production секрет обязателен (fail closed), в dev/test — фиксированный тестовый.
4. Дубль — существующий `findNearbySites`/`GET /api/sites?radius=50&limit=1`; в форме неблокирующая подсказка с названием и расстоянием. Новый endpoint не нужен.
5. Общее (границы, константы, коды ошибок, i18n) — в `packages/shared`; разбор запроса, HMAC, лимитер и UI — в `apps/web`; таблица и запрос — в `packages/db`.

Передача в TASK-45 (модерация заявок): подсказку о дубле в окне заявки делать тем же запросом ближайших площадок в радиусе 50 м (`PROPOSAL_RULES.duplicateRadiusMeters`), показывать название и расстояние, не блокировать «Одобрить». Не дублировать SQL и не добавлять второй алгоритм. Подсказка нужна и для заявок, у которых на момент отправки дубля не было: считать её при открытии окна.

Для TASK-43 нужны миграция `proposal_rate_limits`, новая переменная `PROPOSAL_RATE_LIMIT_SECRET` в `.env.example`/README/runbook и тестовый секрет в `playwright.config.ts`. E2E с настоящей отправкой должен ждать больше 3 секунд от открытия формы.

---

author: critic
created: 2026-12-08T23:48:00Z

---

Ревью TASK-43 (critic): замечаний, требующих возврата в In Progress, нет.

Проверено по коду и запускам:
- AC1–AC4 реально работают, а не просто отмечены. Границы — общий CITIES.minsk.bbox (включительно) на клиенте (блокировка отправки + ошибка поля) и на сервере (400 location/outside_city). Ловушка/elapsedMs<3000 — fake-201 {id} до лимитера, фото и сохранения, без логирования; ответ неотличим от успеха по статусу, заголовкам и телу. Лимит — durable proposal_rate_limits, ключ base64url(HMAC(PROPOSAL_RATE_LIMIT_SECRET, IP)), колонки с IP нет (проверено integration-тестом через information_schema), 429 + Retry-After, production без секрета — 503 fail closed. Дубль — существующий GET /api/sites?radius=50&limit=1, подсказка с названием и расстоянием, отправку не блокирует; передача в TASK-45 зафиксирована в комментарии задачи и ADR 0008 §4.
- Безопасность: IP и секреты не попадают в логи и ответы (в route-тестах проверено отсутствие 'secret'/'libvips' в теле); окно лимита атомарным INSERT ... ON CONFLICT — гонка двух соединений покрыта integration-тестом; Retry-After считается от сохранённого начала окна; ленивая очистка удаляет только просроченные строки и не мешает легитимному трафику (таблица ограничена по размеру).
- Запуски (critic, 2026-12-09): pnpm lint — чисто; pnpm typecheck — чисто; TEST_DATABASE_URL=… pnpm test — 449/449, все 3 integration-теста rateLimits выполнены (не пропущены); playwright e2e/proposals.spec.ts + e2e/admin.spec.ts — 25/25.
- Правила проекта: Zod на границах, без any (только expect.any в тестах), i18n для новых строк, новых зависимостей нет, миграция только добавлена (0002, 0000/0001 не тронуты), ловушка скрыта от людей и дикторов (srOnly + tabIndex=-1 + aria-hidden), конвенции route handlers соответствуют установленному Next.js 16.4.5.

Наблюдения (не блокируют): (1) эффект поиска дубля в ProposalForm не отменяет запрос AbortController'ом — устаревший ответ исключён сравнением точки, функционально безопасно; (2) очистка rateLimits идёт seq scan по выражению — на объёмах пилота приемлемо; (3) clientIp из lib/request.ts покрыт косвенно через тесты loginKey; (4) файл TASK-45 сам не ссылается на передачу правила 50 м — она зафиксирована в комментарии TASK-43, ADR 0008 и спеке 0004; (5) уникальность IP в e2e через Date.now() % 250 — теоретическая коллизия 1/250 внутри часа.

---
<!-- COMMENTS:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Защита публичной формы заявок (ADR 0008): isWithinPilotCity на общем CITIES.minsk.bbox отклоняет точку вне Минска на клиенте и на сервере (400 location/outside_city); скрытая ловушка website и elapsedMs<3000 получают fake-201 без записи, фото и лимитера; durable-лимит 5 заявок/час в новой таблице proposal_rate_limits (миграция 0002, атомарный upsert, ключ HMAC(PROPOSAL_RATE_LIMIT_SECRET, IP), без IP в базе и логах, 429+Retry-After, production без секрета — 503 fail closed); подсказка о дубле в радиусе 50 м через существующий GET /api/sites с названием и расстоянием, отправку не блокирует; правило и запрос переданы TASK-45. Проверено: pnpm lint, typecheck, test (449, включая интеграционные на TEST_DATABASE_URL), build, e2e 80/80; миграция применена к локальной базе по регламенту со снимком.
<!-- SECTION:FINAL_SUMMARY:END -->
