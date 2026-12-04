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
- `pnpm lint` — проверка стиля кода (ESLint)
- `pnpm typecheck` — проверка типов (TypeScript)
- `pnpm test` — запуск unit-тестов (Vitest)
- `pnpm test:e2e` — запуск сквозных тестов (Playwright)

### Окружение (.env)
Создайте файл `.env` в корне проекта на основе `.env.example`. В нем должны быть указаны параметры подключения к базе данных.

## Структура проекта

- `apps/web/` — Next.js приложение (UI + API)
- `packages/db/` — Drizzle ORM, схема и запросы к PostGIS
- `packages/etl/` — импорт данных из Overpass API (OSM)
- `packages/shared/` — общие типы, Zod-схемы и i18n
- `docs/` — роадмап, ADR и спецификации фаз
- `backlog/` — управление задачами
