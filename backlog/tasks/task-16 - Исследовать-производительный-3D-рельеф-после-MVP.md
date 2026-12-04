---
id: TASK-16
title: Исследовать производительный 3D-рельеф после MVP
status: To Do
assignee: []
created_date: '2026-11-19T21:22:00Z'
labels:
  - phase-2
  - web
dependencies:
  - TASK-14
priority: low
type: enhancement
ordinal: 16000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Условный отложенный трек, если пользователь выведет terrain из первой публикации. Не заменяет невыполненный критерий TASK-14 без явного решения и пока не блокирует release.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Выбраны DEM-источник, формат terrain, лицензия, стоимость и лимиты; решение оформлено в ADR
- [ ] #2 На согласованных desktop/mobile-профилях измерены FPS, время загрузки и память; выполнен согласованный бюджет без зависаний MapLibre worker
- [ ] #3 Есть откат к карте без terrain и понятный UI fallback при недоступности DEM
- [ ] #4 Playwright проверяет включение, отключение и fallback рельефа; пользователь принимает визуальный результат
<!-- AC:END -->
