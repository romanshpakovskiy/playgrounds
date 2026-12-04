---
id: TASK-18
title: Сформировать и интегрировать release candidate в main
status: In Progress
assignee: []
created_date: '2026-11-19T21:22:00Z'
updated_date: '2026-12-04T14:02:00Z'
labels:
  - release
  - web
  - data
  - docs
dependencies:
  - TASK-17
documentation:
  - docs/decisions/0004-read-only-mvp-release-platform.md
  - docs/specs/0003-release-ci-osm-sync.md
priority: high
type: chore
ordinal: 18000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Собрать накопленные незакоммиченные изменения и разошедшиеся phase-0/phase-1 ветки в один просмотренный PR. Не переписывать историю ради искусственного разделения уже смешанных TASK-7…15; исключение из правила одна задача—один PR зафиксировать в PR.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Все нужные изменения phase-0, phase-1 и адаптивного UI учтены в PR к main; секреты, .env, build/test-артефакты и посторонние файлы исключены, git diff --check зелёный
- [ ] #2 На чистом checkout проходят frozen install, lint, typecheck, unit и обязательные PostGIS integration-тесты, production build и desktop/mobile e2e; CI TASK-17 зелёный
- [ ] #3 Объём TASK-14 явно принят пользователем, TASK-15 имеет выполненные проверяемые критерии; архитектурный и critic review полного diff завершены
- [ ] #4 ADR и спеки соответствуют фактическому стеку и границам read-only MVP, включая OpenFreeMap и судьбу terrain
- [ ] #5 PR влит в main, release commit и способ отката указаны в итоге; Backlog и документация входят в интегрированную версию
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Локальные коммиты всего накопленного состояния на pilot/pull-up-game: правила проекта и роли, документы, код с задачами Backlog. 2. После указания аккаунта GitHub: приватный репозиторий, защита main. 3. Push и один release PR к main без переписывания истории. 4. После зелёного CI (TASK-17) — слив по решению пользователя.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Ветка pilot/pull-up-game. 2026-12-03: по слову пользователя («подтверждаю, коммить») сделан локальный коммит всего состояния (роадмап, позиция 0.4). Удалённый репозиторий и release PR ждут аккаунта GitHub; gh CLI не установлен.
<!-- SECTION:NOTES:END -->

## Comments

<!-- COMMENTS:BEGIN -->
created: 2026-12-03T18:51:00Z

---

2026-12-03: локальные коммиты на pilot/pull-up-game — 25de327 (правила проекта, роли, README), 8064111 (ADR, спецификации, роадмап, листы приёмки, дизайн персонажа), f5522d3 (карта, игра-пилот, импорт OSM, задачи TASK-1…33 и веха фазы 0). Дерево чистое; git diff --check зелёный; секретов и .env в коммитах нет. Осталось: удалённый репозиторий GitHub, защита main, push, release PR, зелёный CI (TASK-17), слив.

---

created: 2026-12-04T14:02:00Z

---

2026-12-04: по решению пользователя («разбить всё с TASK-7») локальная история pilot/pull-up-game переписана — по одному коммиту на задачу (TASK-6…36) вместо четырёх коммитов-снимков. Это отступление от плана «без переписывания истории», сделанное по указанию пользователя до push. Итоговое дерево не изменилось; восстановленные промежуточные состояния отмечены в сообщениях коммитов, прежняя история — в резервной ссылке refs/backup/pilot-pull-up-game-before-split (локально). Работа 4 декабря (TASK-17, 19, 21, 34–36) закоммичена по задачам. Удалённый репозиторий и release PR по-прежнему ждут аккаунта GitHub.

---
<!-- COMMENTS:END -->
