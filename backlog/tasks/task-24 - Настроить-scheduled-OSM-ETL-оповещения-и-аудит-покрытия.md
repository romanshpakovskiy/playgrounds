---
id: TASK-24
title: Настроить scheduled OSM ETL, оповещения и аудит покрытия
status: To Do
assignee: []
created_date: '2026-11-19T21:26:00Z'
updated_date: '2026-11-19T21:29:00Z'
labels:
  - release
  - data
  - tooling
dependencies:
  - TASK-23
documentation:
  - docs/decisions/0004-read-only-mvp-release-platform.md
  - docs/specs/0003-release-ci-osm-sync.md
priority: high
type: chore
ordinal: 24000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Запускать безопасный ETL через GitHub Actions cron и workflow_dispatch после выбора частоты. Рекомендация для Минска: ежедневно, один production run, timeout 15 минут, exponential backoff и stale threshold 48 часов.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Schedule и ручной workflow_dispatch используют отдельную ETL-role, concurrency lock, timeout и ограниченные повторы с backoff; параллельные запуски одного города исключены
- [ ] #2 Сценарий сначала проверен на staging, затем успешный production run обновляет снимок и last_success_at; принудительный сбой оставляет прежние sites и прежнюю дату последнего успеха
- [ ] #3 Failed workflow и устаревание данных формируют уведомление владельцу; /api/health отражает stale по согласованному порогу без раскрытия внутренних ошибок
- [ ] #4 Аудит каждого запуска сверяет fetched, normalized, upserted, deleted, duplicate и out-of-bbox агрегаты с текущим count по городу и выявляет аномальное падение покрытия
- [ ] #5 Runbook описывает ручной запуск, диагностику, восстановление, Overpass User-Agent/лимиты и хранение агрегированной истории; точные координаты пользователей и секреты не журналируются
<!-- AC:END -->
