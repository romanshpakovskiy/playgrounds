---
id: TASK-39
title: 'R1.3 API: карточка площадки с описанием, адресом и фото'
status: To Do
assignee: []
created_date: '2026-12-06T13:04:00Z'
updated_date: '2026-12-07T18:15:00Z'
labels:
  - api
milestone: m-1
dependencies:
  - TASK-37
priority: high
type: feature
ordinal: 39000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Позиция 1.3 роадмапа. Публичное чтение новых полей площадки и отдача фото по идентификатору.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 GET /api/sites/within отдаёт для каждой площадки `id`, `externalId` (null для своих), название, точку, снаряды, описание, адрес, `photoId` и `source`
- [ ] #2 GET /api/sites/[id] отдаёт карточку одной площадки; 404 для неизвестной и удалённой
- [ ] #3 GET /api/photos/[id] отдаёт изображение с типом image/webp и заголовком долгого кэширования; 404 для отсутствующего фото
- [ ] #4 Заявки на модерации и отклонённые через публичный API недоступны
- [ ] #5 Обработчики покрыты тестами; pnpm lint, pnpm typecheck, pnpm test зелёные
<!-- AC:END -->
