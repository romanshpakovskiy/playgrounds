---
id: TASK-7
title: Shared-контракты bbox и фильтра
status: In Review
assignee: []
created_date: '2026-11-08T21:09:00Z'
updated_date: '2026-12-03T18:24:00Z'
labels:
  - phase-1
dependencies:
  - TASK-5
priority: high
type: chore
ordinal: 7000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Zod-схемы bbox, equipment-фильтра и SiteSummary для карты.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 bboxSchema и bboxQuerySchema валидируют (lon,lat) порядок и west<east, south<north
- [x] #2 equipmentFilterSchema и siteSummarySchema экспортированы
- [x] #3 i18n-ключи map.* добавлены
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Ветка: phase-1/interactive-map.
<!-- SECTION:NOTES:END -->

## Comments

<!-- COMMENTS:BEGIN -->
created: 2026-12-03T18:24:00Z

---

Лист приёмки подготовлен 2026-12-03 в TASK-32: docs/acceptance.md, раздел TASK-7 — по каждому критерию подтверждение и что посмотреть вручную.

---
<!-- COMMENTS:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Добавлены bboxSchema, bboxQuerySchema (west/east/south/north, equipment через запятую, limit до 500), equipmentFilterSchema, siteSummarySchema и i18n-ключи map.*. Lint/typecheck и 47 unit-тестов зелёные.
<!-- SECTION:FINAL_SUMMARY:END -->
