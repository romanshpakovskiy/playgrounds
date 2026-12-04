---
id: TASK-17
title: Добавить CI с PostGIS и Playwright
status: In Progress
assignee: []
created_date: '2026-11-19T21:22:00Z'
updated_date: '2026-12-03T18:59:00Z'
labels:
  - release
  - tooling
dependencies:
  - TASK-14
  - TASK-15
documentation:
  - docs/decisions/0004-read-only-mvp-release-platform.md
  - docs/specs/0003-release-ci-osm-sync.md
priority: high
type: chore
ordinal: 17000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
GitHub Actions рекомендован как основной вариант после создания Git remote. CI должен воспроизводить чистый checkout и не использовать production БД или секреты в PR.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Workflow на pull_request и push в main выполняет frozen pnpm install с кэшем pnpm, lint, typecheck, unit-тесты и production build на закреплённой версии Node.js
- [ ] #2 Сервис PostGIS 16/3.4 проходит health check, миграции применяются к одноразовой БД, integration-тесты обязательны и падают при пропуске вместо silent skip
- [ ] #3 Playwright Chromium запускает production server с детерминированным seed, проверяет desktop и mobile, сохраняет trace/report только при ошибке и не зависит от живого Overpass
- [ ] #4 Настроены permissions contents:read, concurrency, timeout и отсутствие секретов для PR из fork; внешние map-запросы в e2e контролируются
- [ ] #5 Обязательные status checks и branch protection для main задокументированы и проверены на тестовом PR
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Объём сокращён по роадмапу (позиция 0.5): один workflow с сервисом PostGIS — install с кэшем, lint, typecheck, unit с обязательными интеграционными тестами, production build, Playwright на production server с детерминированным seed. Шаги: 1. Тест фикстур seed (раньше кода), затем packages/db/src/seed.ts и команда pnpm db:seed с защитой от запуска на непустой базе. 2. Интеграционные тесты обязательны при CI=true. 3. Playwright: порт через PORT, production server в CI, репортеры, блокировка тяжёлых тайлов. 4. .github/workflows/ci.yml. 5. Локальная эмуляция: отдельная база, build, next start, e2e. 6. README: как устроен CI и как повторить локально; проверка на тестовом PR — после появления remote.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Remote пока нет: реальный запуск workflow ждёт аккаунта GitHub (TASK-18).
<!-- SECTION:NOTES:END -->

## Comments

<!-- COMMENTS:BEGIN -->
created: 2026-12-03T18:59:00Z

---

2026-12-03, локальная эмуляция CI без remote. Сделано: .github/workflows/ci.yml (одна задача с сервисом postgis/postgis:16-3.4: checkout@v7, pnpm/action-setup@v6, setup-node@v7 Node 22 с кэшем, frozen install, lint, typecheck, миграции, pnpm test, pnpm db:seed, build, playwright install --with-deps, e2e, артефакт с отчётом при ошибке; permissions contents:read, concurrency, timeout 20 минут, секретов нет). packages/db/src/seed.ts и pnpm db:seed — 7 детерминированных площадок (тест фикстур: 4 теста), на непустой базе команда отказывается. Интеграционные тесты при CI=true обязательны. playwright.config.ts: порт через PORT, в CI production server (pnpm build && pnpm start), репортеры github и html. e2e карты не запрашивает тайлы, спрайты и шрифты OpenFreeMap — только документ стиля. README: раздел «Проверки и CI». Проверено локально: YAML разбирается; CI=true без TEST_DATABASE_URL — интеграционный набор падает с «TEST_DATABASE_URL is required»; на отдельной базе playgrounds_ci: миграции, 225 тестов зелёные (shared 31, db 25, etl 37, web 132), seed 7 записей, сборка, e2e на production server (порт 3100) 37/37 за 9,7 с; seed отказывается работать на базе с 315 площадками. Критерии не отмечены: реальный запуск, health check сервиса, артефакт и обязательная проверка в защите main подтверждаются только на GitHub после появления remote (TASK-18).

---
<!-- COMMENTS:END -->
