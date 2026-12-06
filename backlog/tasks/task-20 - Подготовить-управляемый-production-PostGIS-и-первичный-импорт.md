---
id: TASK-20
title: Подготовить управляемый production PostGIS и первичный импорт
status: To Do
assignee: []
created_date: '2026-11-19T21:22:00Z'
updated_date: '2026-11-19T21:29:00Z'
labels:
  - release
  - data
dependencies:
  - TASK-18
documentation:
  - docs/decisions/0004-read-only-mvp-release-platform.md
  - docs/specs/0003-release-ci-osm-sync.md
priority: high
type: chore
ordinal: 20000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Создать изолированную production БД после выбора провайдера. Рекомендация: PostgreSQL 16 с PostGIS в регионе ближайшем к приложению, TLS, автоматические backup/PITR и отдельные роли для runtime, ETL и миграций.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Созданы production и отдельная тестовая БД с поддержкой PostGIS, TLS, задокументированными регионом, тарифом, лимитами соединений и стоимостью
- [ ] #2 Настроены автоматические резервные копии и проведено тестовое восстановление; владелец миграций, ETL-role с DML и runtime-role только с SELECT разделены
- [ ] #3 DATABASE_URL для ролей хранится только в секретах выбранных сервисов, не попадает в NEXT_PUBLIC_переменные, Git, логи или preview без необходимости
- [ ] #4 Миграции применены к пустой production БД контролируемым запуском, затем первичный OSM import Минска завершён успешно
- [ ] #5 Первичный снимок проверен по агрегированным count, уникальности external_id, городу и допустимым границам; зафиксированы rollback и порядок повторного запуска без дублей
<!-- AC:END -->
