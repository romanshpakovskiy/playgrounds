# Playgrounds

Карта турников и workout-площадок. Пилотный город — Минск. Проект на начальной фазе: данные OpenStreetMap, nearby API и русская стартовая страница. Интерактивная карта появится в следующей фазе.

## Требования

- Node.js ≥ 20.19
- pnpm (включается один раз через Corepack): `corepack enable pnpm`
- Docker и Docker Compose — для локального PostGIS

## Установка

```bash
corepack enable pnpm        # один раз, чтобы команда pnpm была доступна
pnpm install
cp .env.example .env        # локальные настройки БД и Overpass
```

## Локальная база и данные

```bash
docker compose up -d db     # PostGIS локально
pnpm db:migrate             # применить миграции
pnpm etl:osm --city minsk   # загрузить площадки Минска из OpenStreetMap
```

Повторный `pnpm etl:osm --city minsk` не создаёт дубликаты: записи обновляются по уникальному OSM `external_id`.

## Разработка

```bash
pnpm dev                    # веб-приложение на http://localhost:3000
```

Стартовая страница показывает площадки рядом с центром Минска. API:

```text
http://localhost:3000/api/sites?lon=27.5615&lat=53.9045&radius=10000&limit=10
```

## Проверки

Обязательные перед завершением задачи:

```bash
pnpm lint && pnpm typecheck && pnpm test
```

UI-задачи дополнительно проверяются Playwright:

```bash
pnpm test:e2e
```

Перед первым запуском e2e установите Chromium:

```bash
pnpm --filter @playgrounds/web exec playwright install chromium
```

Для реальных интеграционных тестов PostGIS задайте `TEST_DATABASE_URL`:

```bash
TEST_DATABASE_URL=postgresql://pullup:pullup@localhost:5432/playgrounds \
  pnpm --filter @playgrounds/db test
```

## Учёт задач

Задачи ведутся через [Backlog.md](https://github.com/MrLesk/Backlog.md/). Конфигурация и Markdown-задачи лежат в `backlog/`, правила работы — в `docs/backlog.md`.

```bash
pnpm backlog task list --ready --plain   # доступные задачи
pnpm backlog:board                       # Kanban в терминале
pnpm backlog:web                         # локальный веб-интерфейс
```

## Структура репозитория

```text
apps/web/            Next.js приложение (UI + API routes)
packages/db/         Drizzle схема, миграции, запросы
packages/etl/        Импорт из OSM (Overpass), нормализация тегов
packages/shared/     Zod-схемы, типы, константы (теги оборудования)
backlog/             Markdown-задачи и конфигурация Backlog.md
docs/decisions/      ADR — решения и их причины
docs/specs/          Спеки фаз
docs/backlog.md      Правила очереди задач для агентов
```

## Атрибуция данных

Данные площадок — © OpenStreetMap contributors, лицензия [ODbL](https://www.openstreetmap.org/copyright). Атрибуция отображается в UI и должна сохраняться при использовании данных.
