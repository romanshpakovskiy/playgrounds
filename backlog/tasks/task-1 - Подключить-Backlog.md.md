---
id: TASK-1
title: Подключить Backlog.md
status: In Review
assignee: []
created_date: '2026-11-06T14:30:00Z'
updated_date: '2026-12-03T18:24:00Z'
labels:
  - phase-0
  - tooling
dependencies: []
priority: high
type: chore
ordinal: 1000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Дать агентам файловый учёт задач внутри репозитория с понятными статусами и критериями приёмки.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Backlog.md установлен как project-local devDependency и зафиксирован в lockfile
- [x] #2 Настроены статусы To Do, In Progress, In Review, Done без auto_commit и remote_operations
- [x] #3 CLAUDE.md содержит команды и правила переходов для агентов
- [x] #4 Создание, просмотр и смена статуса задачи проверены через CLI
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Установить локальный CLI, инициализировать backlog, описать команды и проверить создание и смену статуса задачи.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Ветка: phase-0/backlog-task-tracker
<!-- SECTION:NOTES:END -->

## Comments

<!-- COMMENTS:BEGIN -->
created: 2026-12-03T18:24:00Z

---

Лист приёмки подготовлен 2026-12-03 в TASK-32: docs/acceptance.md, раздел TASK-1 — по каждому критерию подтверждение и что посмотреть вручную.

---
<!-- COMMENTS:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Backlog.md 1.55.3 установлен локально, инициализирован и документирован. Созданы TASK-1…TASK-6; создание, просмотр, acceptance criteria и смена статуса проверены через CLI. pnpm install и ESLint успешны; typecheck/test остаются красными из-за незаполненного ETL и отсутствующих DB-тестов исходного каркаса — это выделено в TASK-2.
<!-- SECTION:FINAL_SUMMARY:END -->
