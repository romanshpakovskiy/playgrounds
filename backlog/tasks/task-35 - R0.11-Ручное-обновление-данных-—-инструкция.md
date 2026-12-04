---
id: TASK-35
title: R0.11 Ручное обновление данных — инструкция
status: In Review
assignee: []
created_date: '2026-12-04T10:25:00Z'
updated_date: '2026-12-04T12:57:00Z'
labels:
  - docs
  - data
milestone: m-0
dependencies: []
priority: medium
ordinal: 35000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Позиция 0.11 роадмапа (docs/roadmap.md): ежемесячное обновление площадок из OSM вручную до появления планировщика (TASK-24, фаза 5).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 docs/runbook.md описывает обновление: подготовка, снимок базы, команда запуска, проверки после запуска (число строк, крытые объекты, известное снаряжение) и действия при сбое
- [x] #2 Шаги инструкции выполнены командами из неё на локальной базе; результат записан в задаче
- [x] #3 README ссылается на инструкцию
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
created: 2026-12-04T12:57:00Z

---

Лист приёмки — docs/acceptance.md, раздел «TASK-35».

---
<!-- COMMENTS:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
docs/runbook.md: подготовка (запрос packages/etl/sql/check-sites.sql — всего площадок, со снарядами, крытые), снимок базы (pg_dump -Fc в backups/, папка в .gitignore, проверка списка), запуск pnpm etl:osm --city minsk, проверки (крытых 0, число площадок в пределах 10 %, снаряды не убывают, /api/health, отметки на карте), действия при сбое (повтор при перегрузке Overpass; возврат базы из снимка и перезапуск приложения), журнал запусков. README ссылается на регламент. Шаги выполнены 2026-12-04 на локальной базе: до — 315/62/0; снимок playgrounds-2026-12-04.dump (28 КБ, 9 таблиц); запуск в 14:49 — Imported 315 sites (removed 0 stale) from 315 OSM elements for minsk, 44 с; после — 315/62/0, дублей 0, health ok, отметки на карте есть. Учебный возврат нашёл две ошибки в самой инструкции, обе исправлены: (1) pg_restore -t sites пересоздаёт таблицу без индексов и уникальности external_id — индексы вернулись только полным возвратом из снимка; (2) после пересоздания таблиц старые соединения приложения падали на ST_DWithin (no spatial operator found for st_dwithin, /about отдавал 500), на новых соединениях запрос работал — в регламент добавлен перезапуск приложения после возврата. Условие «крытые» в запросе сверено с фильтром isOutdoorTrainingSite на шести синтетических примерах.
<!-- SECTION:FINAL_SUMMARY:END -->
