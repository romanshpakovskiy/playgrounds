---
id: TASK-10
title: Интерактивная карта UI
status: In Review
assignee: []
created_date: '2026-11-08T21:09:00Z'
updated_date: '2026-12-03T18:24:00Z'
labels:
  - phase-1
  - web
dependencies:
  - TASK-9
priority: high
type: feature
ordinal: 10000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
MapLibre GL + OSM raster на главной странице, фильтр и попапы.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Карта рендерится на / и получает площадки через /api/sites/within
- [x] #2 Фильтр оборудования и попапы работают
- [x] #3 OSM-атрибуция видна на карте
- [x] #4 Playwright e2e зелёные
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Ветка: phase-1/interactive-map.
<!-- SECTION:NOTES:END -->

## Comments

<!-- COMMENTS:BEGIN -->
created: 2026-12-03T18:24:00Z

---

Лист приёмки подготовлен 2026-12-03 в TASK-32: docs/acceptance.md, раздел TASK-10 — по каждому критерию подтверждение и что посмотреть вручную.

---
<!-- COMMENTS:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Карта MapLibre GL + OSM raster на главной странице /, с фильтром оборудования и попапами; старая стартовая страница переехала на /about. Playwright e2e: 6 сценариев зелёные.
<!-- SECTION:FINAL_SUMMARY:END -->
