---
id: TASK-8
title: DB-запрос по bounding box
status: In Review
assignee: []
created_date: '2026-11-08T21:09:00Z'
updated_date: '2026-12-03T18:24:00Z'
labels:
  - phase-1
  - data
dependencies:
  - TASK-7
priority: high
type: feature
ordinal: 8000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
findSitesInBoundingBox с фильтром оборудования через && и ST_MakeEnvelope.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Тесты запросов написаны до реализации
- [x] #2 bbox-запрос параметризован и использует GiST-индекс geography
- [x] #3 Фильтр оборудования — любое из выбранных
- [x] #4 Integration-тест на PostGIS проходит или skipped без TEST_DATABASE_URL
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Ветка: phase-1/interactive-map.
<!-- SECTION:NOTES:END -->

## Comments

<!-- COMMENTS:BEGIN -->
created: 2026-12-03T18:24:00Z

---

Лист приёмки подготовлен 2026-12-03 в TASK-32: docs/acceptance.md, раздел TASK-8 — по каждому критерию подтверждение и что посмотреть вручную.

---
<!-- COMMENTS:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Реализован findSitesInBoundingBox через ST_MakeEnvelope и && с GiST-индексом; фильтр оборудования — любое из выбранных через array overlap. Unit и PostGIS integration-тесты зелёные (17 тестов).
<!-- SECTION:FINAL_SUMMARY:END -->
