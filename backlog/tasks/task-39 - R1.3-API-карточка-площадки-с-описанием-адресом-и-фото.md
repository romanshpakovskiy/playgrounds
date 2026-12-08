---
id: TASK-39
title: 'R1.3 API: карточка площадки с описанием, адресом и фото'
status: In Review
assignee: []
created_date: '2026-12-06T13:04:00Z'
updated_date: '2026-12-07T18:56:00Z'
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
- [x] #1 GET /api/sites/within отдаёт для каждой площадки `id`, `externalId` (null для своих), название, точку, снаряды, описание, адрес, `photoId` и `source`
- [x] #2 GET /api/sites/[id] отдаёт карточку одной площадки; 404 для неизвестной и удалённой
- [x] #3 GET /api/photos/[id] отдаёт изображение с типом image/webp и заголовком долгого кэширования; 404 для отсутствующего фото
- [x] #4 Заявки на модерации и отклонённые через публичный API недоступны
- [x] #5 Обработчики покрыты тестами; pnpm lint, pnpm typecheck, pnpm test зелёные
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Тесты обработчиков, сначала красные: `GET /api/sites/[id]` — карточка, 404 для неизвестной и удалённой, 400 для идентификатора не-uuid; `GET /api/photos/[id]` — `image/webp`, долгое кэширование, 404.
2. Обработчики: карточка через `findSiteById`, фото через `getPhoto`.
3. `/api/sites/within`: убедиться тестами, что отдаёт новые поля каждой площадки.
4. Проверки, e2e нового маршрута, лист приёмки, In Review.
<!-- SECTION:PLAN:END -->

## Comments

<!-- COMMENTS:BEGIN -->
created: 2026-12-07T18:56:00Z

---

Лист приёмки — docs/acceptance.md, раздел «TASK-39».

---
<!-- COMMENTS:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Публичный API карточки площадки: `GET /api/sites/[id]` (карточка, 404 для неизвестной и удалённой, 400 для идентификатора не uuid без обращения к базе, 503 без текста ошибки) и `GET /api/photos/[id]` (image/webp, Cache-Control public на год с immutable, 404 с no-store). Фото публично отдаётся только прикреплённое к видимой площадке — `getPublishedPhoto`; фото непроверенных заявок и удалённых площадок недоступно. Схемы `siteIdSchema` и `photoIdSchema` в `packages/shared`. Проверки 2026-12-07: lint, typecheck, 295 тестов, e2e 51 из 51, сборка с 11 маршрутами; на дев-сервере фото прошло от базы до HTTP без искажений. Код не закоммичен.
<!-- SECTION:FINAL_SUMMARY:END -->
