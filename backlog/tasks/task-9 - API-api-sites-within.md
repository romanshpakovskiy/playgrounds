---
id: TASK-9
title: API /api/sites/within
status: In Review
assignee: []
created_date: '2026-11-08T21:09:00Z'
updated_date: '2026-12-03T18:24:00Z'
labels:
  - phase-1
  - web
dependencies:
  - TASK-8
priority: high
type: feature
ordinal: 9000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Маршрут bbox-запроса с Zod-валидацией и injectable finder.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Unit-тесты написаны до route и покрывают невалидные bbox/equipment
- [x] #2 GET /api/sites/within возвращает SiteSummary[]
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Ветка: phase-1/interactive-map.
<!-- SECTION:NOTES:END -->

## Comments

<!-- COMMENTS:BEGIN -->
created: 2026-12-03T18:24:00Z

---

Лист приёмки подготовлен 2026-12-03 в TASK-32: docs/acceptance.md, раздел TASK-9 — по каждому критерию подтверждение и что посмотреть вручную.

---
<!-- COMMENTS:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Добавлен GET /api/sites/within с Zod-валидацией bbox и equipment, injectable finder для тестов. Unit-тесты покрывают невалидные bbox/equipment и пустой фильтр. 52 unit-теста зелёные.
<!-- SECTION:FINAL_SUMMARY:END -->
