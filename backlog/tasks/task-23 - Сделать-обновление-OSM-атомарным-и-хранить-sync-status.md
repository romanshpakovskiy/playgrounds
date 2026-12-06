---
id: TASK-23
title: Сделать обновление OSM атомарным и хранить sync status
status: To Do
assignee: []
created_date: '2026-11-19T21:26:00Z'
updated_date: '2026-12-03T18:39:00Z'
labels:
  - release
  - data
dependencies:
  - TASK-22
documentation:
  - docs/decisions/0004-read-only-mvp-release-platform.md
  - docs/specs/0003-release-ci-osm-sync.md
priority: high
type: feature
ordinal: 23000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Заменить модель только-upsert на безопасный полный снимок. До миграции architect и пользователь выбирают staging table либо sync_runs плюс last_seen_run_id; рекомендация — вторая схема с одной транзакцией на город.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 ADR и additive migration фиксируют выбранную модель запуска, last successful sync, source timestamp и связь площадок с полным снимком без изменения уже применённой миграции
- [ ] #2 Overpass snapshot полностью получен и проходит Zod, координатные, duplicate и plausibility-проверки до открытия транзакции изменения production sites
- [ ] #3 Upsert, пометка устаревших и удаление только отсутствующих записей текущего города, а также success status выполняются атомарно; delete невозможен при failed, partial, пустом или аномальном снимке без ручного override
- [ ] #4 Integration-тесты доказывают отсутствие удалений при fetch/validation/upsert failure, корректное удаление после полного success, изоляцию другого города и идемпотентный повтор
- [ ] #5 Хранятся started/finished/last_success_at, состояние, fetched/imported/deleted counts и sanitized error; health/UI показывают дату последнего успеха, а логи содержат только агрегаты
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
created: 2026-12-03T18:39:00Z

---

2026-12-03, TASK-33: часть задачи реализована — импорт теперь удаляет записи города, отсутствующие в непустом снимке OSM, в одной транзакции с загрузкой (packages/db/src/queries/sites.ts, deleteSitesMissingFromSnapshot; packages/etl/src/etl.ts). Остаются: sync status, проверка на тестовом запуске, оповещения.

---
<!-- COMMENTS:END -->
