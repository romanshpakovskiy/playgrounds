---
id: TASK-14
title: Добавить 3D-здания
status: In Review
assignee: []
created_date: '2026-11-08T22:00:00Z'
updated_date: '2026-12-03T18:24:00Z'
labels:
  - phase-1
  - web
dependencies:
  - TASK-13
priority: medium
type: enhancement
ordinal: 14000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Объём сокращён 2026-12-03 по решению пользователя (роадмап docs/roadmap.md, раздел 16, пункт 2): рельеф (terrain) выведен из MVP из-за производительности; в задаче остаются 3D-здания через векторные тайлы. Исследование рельефа отложено в TASK-16.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 3D-здания рендерятся через векторные тайлы при нужном зуме
- [x] #2 e2e карты (e2e/map.spec.ts) зелёные на текущем дереве
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Ветка: phase-1/interactive-map.
<!-- SECTION:NOTES:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: architect
created: 2026-11-19T21:27:00Z

---

Architect audit 2026-11-20: AC1 terrain не выполнен и был удалён из-за производительности. Для Done требуется либо реализовать и принять terrain, либо явное решение пользователя вывести его из MVP с обновлением названия/AC/спеки. Создана условная отложенная TASK-16; она сама по себе не закрывает TASK-14.

---

created: 2026-12-03T18:11:00Z

---

До сокращения: AC «Карта имеет объёмный рельеф» не выполнен и 3 декабря 2026 года снят по решению пользователя; прежний AC «e2e зелёные» был отмечен, но три теста карты падали — они исправлены в TASK-29 (дефекты самих тестов).

---

created: 2026-12-03T18:16:00Z

---

Проверка 2026-12-03 (TASK-29): 3D-здания видны на скриншоте карты на зуме 15 с наклоном 45°; e2e/map.spec.ts — 14/14 после исправления трёх дефектов самих тестов.

---

created: 2026-12-03T18:24:00Z

---

Лист приёмки подготовлен 2026-12-03 в TASK-32: docs/acceptance.md, раздел TASK-14 — по каждому критерию подтверждение и что посмотреть вручную.

---
<!-- COMMENTS:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Implemented 3D buildings via vector tiles and stabilized map initialization. Fixed e2e timeouts by resolving MapLibre worker loading issues in Next.js dev. Volume relief (terrain) was removed as it caused significant performance issues and e2e timeouts.
<!-- SECTION:FINAL_SUMMARY:END -->
