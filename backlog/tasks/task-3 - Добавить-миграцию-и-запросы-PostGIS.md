---
id: TASK-3
title: Добавить миграцию и запросы PostGIS
status: In Review
assignee: []
created_date: '2026-11-06T14:30:00Z'
updated_date: '2026-12-03T18:24:00Z'
labels:
  - phase-0
  - data
dependencies:
  - TASK-2
priority: high
type: feature
ordinal: 3000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Реализовать хранение площадок и безопасные геозапросы через packages/db/src/queries.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Тесты запросов написаны до реализации
- [x] #2 Миграция включает PostGIS, geography(Point, 4326), уникальный external_id и GiST-индекс
- [x] #3 Nearby-запрос и OSM upsert параметризованы и используют порядок (lon, lat)
- [x] #4 Миграция и повторный upsert проверены на локальном PostGIS
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Написать unit-тесты для EWKB/WKT, nearby SQL и upsert SQL. 2. Сгенерировать миграцию PostGIS и реализовать queries. 3. Запустить локальный PostGIS, применить миграцию и проверить nearby и повторный upsert. 4. Выполнить lint, typecheck и test.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Ветка: phase-0/postgis-queries. TASK-2 находится In Review; продолжение явно запрошено пользователем.
<!-- SECTION:NOTES:END -->

## Comments

<!-- COMMENTS:BEGIN -->
created: 2026-12-03T18:24:00Z

---

Лист приёмки подготовлен 2026-12-03 в TASK-32: docs/acceptance.md, раздел TASK-3 — по каждому критерию подтверждение и что посмотреть вручную.

---
<!-- COMMENTS:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Добавлена миграция PostGIS с geography(Point, 4326), unique external_id и GiST-индексом. Реализованы параметризованные nearby и chunked OSM upsert; исправлен EWKB parser. Локальный PostGIS запущен, миграция применена и повторно проверена. Integration-тест подтвердил порядок, фильтрацию по радиусу, пустой equipment и обновление без дублей. Lint/typecheck зелёные; 27 тестов пройдено, включая 11 DB и PostGIS.
<!-- SECTION:FINAL_SUMMARY:END -->
