# Playgrounds

Карта турников и workout-площадок. Пилотный город — Минск.

## Быстрый старт

### Требования
- Node.js >= 20.19.0
- Docker и Docker Compose (для БД)
- pnpm

### Установка
1. Установите зависимости:
   ```bash
   pnpm install
   ```

2. Запустите базу данных:
   ```bash
   docker compose up -d db
   ```

3. Примените миграции:
   ```bash
   pnpm db:migrate
   ```
   Применяются только те миграции, которых в базе ещё нет. Если новая миграция приехала с обновлением ветки (`packages/db/migrations/`), на базе с данными сначала сделайте снимок — порядок в `docs/runbook.md`, раздел «Миграция базы после обновления кода».

4. Загрузите данные из OpenStreetMap для Минска:
   ```bash
   pnpm etl:osm --city minsk
   ```

5. Запустите веб-приложение:
   ```bash
   pnpm dev
   ```
   Приложение будет доступно по адресу `http://localhost:3000`.

## Разработка и проверки

### Основные команды
- `pnpm dev` — запуск в режиме разработки
- `pnpm build` и `pnpm start` — production-сборка и запуск
- `pnpm lint` — проверка стиля кода (ESLint)
- `pnpm typecheck` — проверка типов (TypeScript)
- `pnpm test` — unit- и интеграционные тесты (Vitest)
- `pnpm test:e2e` — сквозные тесты (Playwright)
- `pnpm etl:osm --city minsk` — импорт площадок из OpenStreetMap; раз в месяц — по регламенту в `docs/runbook.md` (снимок базы, проверки, возврат при сбое)
- `pnpm db:seed` — тестовые площадки для e2e (только для пустой базы)

### Проверки и CI

Перед завершением задачи: `pnpm lint && pnpm typecheck && pnpm test`; для интерфейса — ещё `pnpm test:e2e` или скриншот.

- Интеграционные тесты PostGIS включаются переменной `TEST_DATABASE_URL`. Нужна отдельная база: тесты стирают таблицы `sites`, `site_proposals` и `photos`. В CI (`CI=true`) они обязательны — без базы падают, а не пропускаются.
- Для e2e нужны площадки в базе. Вместо живого импорта из OSM есть детерминированный набор — `pnpm db:seed`; на непустой базе команда откажется, `--force` заменяет содержимое.
- CI (`.github/workflows/ci.yml`) — одна задача с сервисом PostGIS 16/3.4: установка с кэшем, lint, typecheck, миграции, unit- и интеграционные тесты, seed, production build и Playwright на production server. Тайлы и шрифты карты в e2e не запрашиваются — только документ стиля.
- Отчёт Playwright сохраняется артефактом при ошибке.
- Один тест e2e (`e2e/proposals.spec.ts`, «sending creates a pending proposal…») отправляет настоящую заявку в базу приложения — адрес берётся из `.env` (`DATABASE_URL`), в CI из окружения, — сверяет её с тем, что введено в форму, и убирает; после прогона база остаётся как была. Остальные тесты формы отправку подменяют.
- Дев-сервер может попасть в цикл перезагрузок: в его терминале идут `GET /` несколько раз в секунду и «Compiled in …», а e2e падает по таймауту на `page.goto` (в браузере — `reloadPage: HMR hash mismatch`). Случилось один раз 2026-12-07 — при открытой вкладке Chrome с расширениями и параллельном прогоне e2e после периода ошибки компиляции; причина до конца не выяснена, с одним клиентом не повторяется. Лечение — перезапустить `pnpm dev`.

Повторить CI локально:

```bash
docker compose up -d db
docker exec playgrounds-db-1 psql -U pullup -d postgres -c "CREATE DATABASE playgrounds_ci"
export DATABASE_URL=...        # как в .env, но с базой playgrounds_ci
export TEST_DATABASE_URL=$DATABASE_URL
export CI=true
pnpm install --frozen-lockfile && pnpm lint && pnpm typecheck
pnpm db:migrate && pnpm test && pnpm db:seed
pnpm build && pnpm test:e2e    # Playwright сам соберёт и запустит production server
```

Защита `main`: после первого зелёного запуска в Settings → Branches сделать проверку `Checks, tests and e2e` обязательной.

### Окружение (.env)
Создайте файл `.env` в корне проекта на основе `.env.example`. В нем должны быть указаны параметры подключения к базе данных.

## Структура проекта

- `apps/web/` — Next.js приложение (UI + API)
- `packages/db/` — Drizzle ORM, схема и запросы к PostGIS
- `packages/etl/` — импорт данных из Overpass API (OSM)
- `packages/images/` — приём присланных фото: проверка по содержимому, WebP до 1280 px без метаданных (`sharp`)
- `packages/shared/` — общие типы, Zod-схемы и i18n
- `docs/` — роадмап, регламент обновления данных, ADR и спецификации фаз
- `backlog/` — управление задачами
