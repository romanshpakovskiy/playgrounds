---
id: TASK-3
title: Добавить миграцию и запросы PostGIS
status: To Do
assignee: []
created_date: '2026-11-06T14:30:00Z'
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
- [ ] #1 Тесты запросов написаны до реализации
- [ ] #2 Миграция включает PostGIS, geography(Point, 4326), уникальный external_id и GiST-индекс
- [ ] #3 Nearby-запрос и OSM upsert параметризованы и используют порядок (lon, lat)
- [ ] #4 Миграция и повторный upsert проверены на локальном PostGIS
<!-- AC:END -->
