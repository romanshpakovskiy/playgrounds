---
id: TASK-17
title: Добавить CI с PostGIS и Playwright
status: To Do
assignee: []
created_date: '2026-11-19T21:22:00Z'
updated_date: '2026-11-19T21:29:00Z'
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
