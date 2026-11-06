---
id: TASK-2
title: Стабилизировать базовый каркас и unit-проверки
status: To Do
assignee: []
created_date: '2026-11-06T14:30:00Z'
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
- [ ] #1 pnpm install завершается успешно на чистом checkout
- [ ] #2 Zod-схемы и shared-пакет покрыты unit-тестами
- [ ] #3 pnpm lint, pnpm typecheck и pnpm test завершаются успешно
<!-- AC:END -->
