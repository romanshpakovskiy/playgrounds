---
id: TASK-5
title: Добавить API и стартовый UI с e2e
status: In Review
assignee: []
created_date: '2026-11-06T14:30:00Z'
updated_date: '2026-12-03T18:24:00Z'
labels:
  - phase-0
  - web
dependencies:
  - TASK-3
priority: medium
type: feature
ordinal: 5000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Добавить nearby API и русскую стартовую страницу с обязательной OSM-атрибуцией.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 API unit-тесты написаны до route и покрывают невалидные параметры
- [x] #2 Пользовательские строки взяты из i18n-словаря с локалью ru
- [x] #3 На странице есть ссылка © OpenStreetMap contributors на ODbL
- [x] #4 lint, typecheck, unit tests и Playwright e2e зелёные
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. API unit-тесты с внедрённым finder. 2. route GET /api/sites через nearbyQuerySchema и findNearbySites. 3. Стартовая страница на русском с i18n и OSM-атрибуцией. 4. Playwright e2e. 5. lint/typecheck/test/test:e2e.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Ветка: phase-0/web-api-ui. Данные Минска уже в локальном PostGIS из TASK-4.
<!-- SECTION:NOTES:END -->

## Comments

<!-- COMMENTS:BEGIN -->
created: 2026-12-03T18:24:00Z

---

Лист приёмки подготовлен 2026-12-03 в TASK-32: docs/acceptance.md, раздел TASK-5 — по каждому критерию подтверждение и что посмотреть вручную.

---
<!-- COMMENTS:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Добавлен nearby API GET /api/sites с Zod-валидацией и внедрённым finder для тестов. Стартовая страница на русском использует i18n-словарь и выводит площадки из PostGIS; есть ссылка © OpenStreetMap contributors на ODbL. Playwright e2e: 3 сценария прошли. Lint/typecheck и 40 unit-тестов зелёные; pnpm build успешен.
<!-- SECTION:FINAL_SUMMARY:END -->
