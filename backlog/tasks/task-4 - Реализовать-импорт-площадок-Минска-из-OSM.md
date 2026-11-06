---
id: TASK-4
title: Реализовать импорт площадок Минска из OSM
status: To Do
assignee: []
created_date: '2026-11-06T14:30:00Z'
labels:
  - phase-0
  - data
dependencies:
  - TASK-3
priority: high
type: feature
ordinal: 4000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Добавить Overpass ETL с Zod-валидацией, нормализацией оборудования и идемпотентной записью.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Тесты нормализации написаны до реализации
- [ ] #2 Overpass-ответ и аргументы CLI валидируются через shared Zod-схемы
- [ ] #3 pnpm etl:osm --city minsk успешно загружает данные
- [ ] #4 Повторный запуск не создаёт дубликаты и не логирует координаты пользователей
<!-- AC:END -->
