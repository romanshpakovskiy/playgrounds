---
id: TASK-4
title: Реализовать импорт площадок Минска из OSM
status: In Review
assignee: []
created_date: '2026-11-06T14:30:00Z'
updated_date: '2026-12-03T18:24:00Z'
labels:
  - phase-0
  - data
dependencies:
  - TASK-3
priority: high
type: feature
ordinal: 4000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Добавить Overpass ETL с Zod-валидацией, нормализацией оборудования и идемпотентной записью.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Тесты нормализации написаны до реализации
- [x] #2 Overpass-ответ и аргументы CLI валидируются через shared Zod-схемы
- [x] #3 pnpm etl:osm --city minsk успешно загружает данные
- [x] #4 Повторный запуск не создаёт дубликаты и не логирует координаты пользователей
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Тесты нормализации, построителя запроса и ETL с mock fetch/executor. 2. Реализация чистой нормализации, Overpass fetch и CLI. 3. Unit lint/typecheck. 4. Реальный pnpm etl:osm --city minsk в локальный PostGIS и повторный запуск.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Ветка: phase-0/osm-etl. TASK-3 In Review; импорт использует уже реализованные upsertOsmSites.
<!-- SECTION:NOTES:END -->

## Comments

<!-- COMMENTS:BEGIN -->
created: 2026-12-03T18:24:00Z

---

Лист приёмки подготовлен 2026-12-03 в TASK-32: docs/acceptance.md, раздел TASK-4 — по каждому критерию подтверждение и что посмотреть вручную.

---
<!-- COMMENTS:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Реализован Overpass ETL: построитель запроса по bbox Минска, fetch с User-Agent, Zod-валидация ответа и нормализация оборудования. CLI pnpm etl:osm --city minsk загрузил 321 площадку; повторный запуск сохранил 321 уникальный external_id без дублей. Логируются только количества, координаты пользователей не логируются. Lint/typecheck и 37 unit-тестов зелёные.
<!-- SECTION:FINAL_SUMMARY:END -->
