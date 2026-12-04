---
id: TASK-19
title: Подготовить публичный read-only API и health check
status: In Progress
assignee: []
created_date: '2026-11-19T21:22:00Z'
updated_date: '2026-12-03T18:59:00Z'
labels:
  - release
  - web
  - data
dependencies:
  - TASK-18
documentation:
  - docs/decisions/0004-read-only-mvp-release-platform.md
  - docs/specs/0003-release-ci-osm-sync.md
priority: high
type: feature
ordinal: 19000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Защитить публичные Route Handlers до открытия URL. Рекомендуемая отправная точка: 60 запросов в минуту на IP с burst 20, лимит выборки не более 500 и ограничение bbox территорией пилота; окончательные значения подтверждаются нагрузочной проверкой.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Web runtime выполняет только чтение площадок; GET /api/sites и /api/sites/within имеют ограничение bbox, limit, таймаут БД и предсказуемые ответы 400/429/5xx без внутренних деталей
- [ ] #2 Rate limit и ограничения запросов покрыты unit/integration-тестами, включая попытку всемирного bbox и превышение допустимой частоты
- [ ] #3 GET /api/health проверяет доступность БД отдельным коротким запросом, возвращает только агрегированный статус и версию и не раскрывает секреты или координаты
- [ ] #4 Application и provider access logs не содержат query string с геолокацией, точных координат пользователя, map click events или DATABASE_URL; документированы retention и доступ к логам
- [ ] #5 При недоступности БД или OpenFreeMap интерфейс показывает безопасное понятное состояние ошибки; smoke и e2e проверяют read-only сценарии
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Объём сокращён по роадмапу (позиция 0.7): сейчас — GET /api/health с отдельным коротким запросом к базе, без secrets и координат, только агрегированный статус и версия (тесты раньше кода). Лимиты параметров уже есть в схемах; отдельный лимитер запросов — если появится проблема. Не подтверждено до деплоя: логи платформы, мониторинг, ответы 429/5xx на недоступную базу в интерфейсе.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
AC1, AC4, AC5 частично закрываются только на платформе (TASK-22).
<!-- SECTION:NOTES:END -->
