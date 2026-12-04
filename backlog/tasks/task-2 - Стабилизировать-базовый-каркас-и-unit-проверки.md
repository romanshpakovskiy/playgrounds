---
id: TASK-2
title: Стабилизировать базовый каркас и unit-проверки
status: In Review
assignee: []
created_date: '2026-11-06T14:30:00Z'
updated_date: '2026-12-03T18:24:00Z'
labels:
  - phase-0
  - foundation
dependencies: []
priority: high
type: chore
ordinal: 2000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Завершить настройку частично созданного монорепозитория из коммита c98ba4f и добиться воспроизводимой установки и базовых проверок.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 pnpm install завершается успешно на чистом checkout
- [x] #2 Zod-схемы и shared-пакет покрыты unit-тестами
- [x] #3 pnpm lint, pnpm typecheck и pnpm test завершаются успешно
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Воспроизвести ошибки базовых проверок. 2. Исправить конфигурацию пустых ещё пакетов и ESLint. 3. Дополнить unit-тесты shared-контрактов. 4. Проверить frozen install, lint, typecheck и test.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Ветка: phase-0/stabilize-scaffold. Основа включает коммит интеграции Backlog.md, чтобы задачи были доступны в репозитории.
<!-- SECTION:NOTES:END -->

## Comments

<!-- COMMENTS:BEGIN -->
created: 2026-12-03T18:24:00Z

---

Лист приёмки подготовлен 2026-12-03 в TASK-32: docs/acceptance.md, раздел TASK-2 — по каждому критерию подтверждение и что посмотреть вручную.

---
<!-- COMMENTS:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Базовые проверки стабилизированы. Для пакетов без реализации убраны преждевременные test/typecheck-скрипты до TASK-3…TASK-5; shared-схемы покрыты 16 unit-тестами. ESLint настроен для App Router без ложных предупреждений. Во временном чистом clone успешно выполнены pnpm install --frozen-lockfile, lint, typecheck и test.
<!-- SECTION:FINAL_SUMMARY:END -->
