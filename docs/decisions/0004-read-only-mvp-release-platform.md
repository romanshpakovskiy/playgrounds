# ADR 0004 — Платформа read-only MVP, CI и обновление OSM

Дата: 2026-11-20

Статус: **Proposed**. Хостинг, домен, частота синхронизации, политика правок OSM и модель синхронизации требуют подтверждения пользователя.

## Контекст

Приложение представляет собой Next.js 16 монорепозиторий с Route Handlers, PostgreSQL/PostGIS и Overpass ETL. На момент анализа Git remote, CI и production-окружение отсутствуют. ETL выполняет только upsert, не удаляет исчезнувшие из OSM объекты и не хранит состояние синхронизации. Публичная карта использует OpenFreeMap; OSM/ODbL-атрибуция обязательна.

MVP остаётся read-only: никаких пользовательских добавлений, локальных overwrite и автоматических записей в OSM. Точные координаты устройства пользователя не должны попадать в application/access logs, traces, ошибки или обращения.

## Рекомендуемая конфигурация

- Next.js: **Vercel**, production только из `main` после обязательных CI checks.
- БД: **Neon PostgreSQL 16 с PostGIS**, TLS, backup/PITR, регион рядом с приложением.
- CI и scheduler: **GitHub Actions**, GitHub-репозиторий и branch protection для `main`.
- Первый URL: `*.vercel.app`; собственный домен можно подключить отдельно без смены архитектуры.
- Синхронизация Минска: **ежедневно**, ручной `workflow_dispatch`, один активный production run, stale threshold 48 часов.
- Канал ошибок: ссылка на объект OSM и предзаполненная GitHub issue после явного действия пользователя; исправления вручную вносятся в OSM и приходят следующей успешной синхронизацией.

Тарифы, квоты, поддержка PostGIS, доступность backup/PITR, регионы и фактический формат access logs проверяются перед созданием ресурсов. Бесплатность или достаточность конкретного тарифа не предполагается.

### Альтернативы

1. **Vercel + Supabase Postgres**: аналогичная эксплуатационная модель; выбрать при предпочтении Supabase после проверки PostGIS, pooling, backup и стоимости.
2. **Render или Railway для Next.js и PostgreSQL**: проще постоянный Node-процесс и внутренняя сеть, но отдельно проверить managed PostGIS, хранение, backup, HTTPS, scheduler и стоимость.
3. **Self-hosted VPS + Docker Compose**: максимум контроля, но не рекомендуется для первого MVP из-за patching, TLS, backup, мониторинга и восстановления своими силами.
4. **GitLab CI**: приемлемо, если основной репозиторий будет в GitLab; тогда issue channel и scheduler переносятся в GitLab.
5. **Vercel Cron**: не рекомендован для ETL — ограничения duration, HTTP-invocation semantics и необходимость выдавать web runtime права записи. Отдельный GitHub Actions runner с ETL-only role безопаснее.

## Секреты и роли БД

- `migration` role: DDL и применение миграций, только контролируемый запуск.
- `etl` role: DML только для таблиц синхронизации и площадок, только GitHub Actions secret.
- `runtime` role: `SELECT` только на нужные таблицы, только Vercel production secret.
- Preview не получают production write credentials. Production БД не используется в CI и e2e.
- Секреты не используют префикс `NEXT_PUBLIC_`, не записываются в репозиторий и не выводятся в логи.

Миграции запускаются отдельно от serverless startup. Перед первым запуском: миграция на пустую БД, проверка PostGIS, первичный импорт, агрегированная валидация покрытия, затем production smoke.

## CI

Для PR и `push` в `main`:

1. Чистый checkout, закреплённый Node.js, pnpm из `packageManager`, `pnpm install --frozen-lockfile`, кэш pnpm store.
2. `lint`, `typecheck`, unit tests и production `build`.
3. Одноразовый PostGIS 16/3.4 service с health check и миграциями. Integration job обязан падать, если integration-тесты пропущены.
4. Playwright Chromium против production server с детерминированным seed, desktop/mobile viewport, traces только при ошибке. Живой Overpass не используется; внешние map-запросы контролируются для воспроизводимости.
5. `permissions: contents: read`, concurrency, timeouts, никаких production secrets в PR и никакого `pull_request_target` для непроверенного кода.

## Публичный API, HTTPS и приватность

- Только GET для данных; runtime не имеет прав записи.
- Начальная рекомендация: 60 запросов/минуту на IP, burst 20, `limit <= 500`, ограничение bbox зоной пилота, короткий query timeout. Параметры подтверждаются нагрузочной проверкой.
- `/api/health` проверяет БД и позже свежесть последнего успешного снимка; ответ содержит только агрегированный статус, версию и дату синхронизации.
- HTTPS и redirect HTTP обеспечивает хостинг; security headers и внешний uptime monitor являются release gate.
- Не логировать full URL/query string для `/api/sites*`, geolocation, click events, секреты и внутренние SQL/DB errors. В production e2e traces используются только синтетические координаты.
- Перед публикацией проверить реальные provider access logs. Если исключить query string нельзя, запросы после геолокации должны использовать укрупнённую сетку bbox либо провайдер/режим логирования нужно заменить. Настройки приложения без подтверждения поведения хостинга недостаточны.

## Безопасная синхронизация

Рекомендуемая модель: `sync_runs` и `sites.last_seen_run_id`; возможен индекс последнего successful run по `(city, finished_at)`. Альтернатива — staging table с полным снимком. Выбор является изменением схемы и подтверждается пользователем до additive migration.

Алгоритм рекомендуемой модели:

1. Создать run в состоянии `running` без изменения `sites`.
2. Получить весь Overpass snapshot вне транзакции БД; валидировать схему, границы, уникальность external ID, source timestamp и правдоподобие количества. Нулевой, частичный или аномально меньший снимок отклоняется; ручной override журналируется.
3. В одной транзакции выполнить upsert всех элементов с текущим run ID, удалить только записи текущего города, не встреченные в полном снимке, и пометить run `success` с агрегированными счётчиками.
4. При любой ошибке транзакция откатывается, run помечается `failed`, а прежний successful date и данные остаются без изменений.
5. Scheduler имеет lock по городу, timeout и ограниченные retry/backoff. Мониторинг отличает failed run от stale data.

Аудит сравнивает `fetched`, `normalized`, `upserted`, `deleted`, duplicates, out-of-bbox и текущий count по городу. В логах только агрегаты и sanitized error category.

## Последствия

- Появляются внешние сервисы и расходы, требующие владельца аккаунтов и секретов.
- Нужны новые миграции и отдельные DB roles.
- OSM остаётся источником истины; локальные исправления не расходятся с ним.
- Публичная доступность зависит также от OpenFreeMap и Overpass; ошибки этих сервисов не должны разрушать последний успешный снимок.
