---
id: TASK-13
title: Перейти на векторные тайлы OpenFreeMap
status: In Review
assignee: []
created_date: '2026-11-08T22:00:00Z'
updated_date: '2026-12-03T18:24:00Z'
labels:
  - phase-1
  - web
dependencies:
  - TASK-12
priority: high
type: enhancement
ordinal: 13000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Заменить растровую подложку OSM на векторный стиль OpenFreeMap liberty; зафиксировать в ADR 0003.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Карта использует векторный стиль https://tiles.openfreemap.org/styles/liberty
- [x] #2 Атрибуция OSM/OpenFreeMap сохранена
- [x] #3 e2e зелёные
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Ветка: phase-1/interactive-map.
<!-- SECTION:NOTES:END -->

## Comments

<!-- COMMENTS:BEGIN -->
created: 2026-12-03T18:24:00Z

---

Лист приёмки подготовлен 2026-12-03 в TASK-32: docs/acceptance.md, раздел TASK-13 — по каждому критерию подтверждение и что посмотреть вручную.

---
<!-- COMMENTS:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Подложка заменена на векторный стиль OpenFreeMap liberty; добавлена атрибуция OpenFreeMap и ADR 0003. e2e зелёные.
<!-- SECTION:FINAL_SUMMARY:END -->
