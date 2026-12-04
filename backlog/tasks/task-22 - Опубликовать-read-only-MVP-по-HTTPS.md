---
id: TASK-22
title: Опубликовать read-only MVP по HTTPS
status: To Do
assignee: []
created_date: '2026-11-19T21:26:00Z'
updated_date: '2026-11-19T21:29:00Z'
labels:
  - release
  - web
dependencies:
  - TASK-19
  - TASK-20
  - TASK-21
documentation:
  - docs/decisions/0004-read-only-mvp-release-platform.md
  - docs/specs/0003-release-ci-osm-sync.md
priority: high
type: chore
ordinal: 22000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Развернуть интегрированный main после выбора хостинга и домена. Рекомендация: Vercel для Next.js, управляемый Neon PostgreSQL с PostGIS, автоматический HTTPS; production deploy только после обязательных CI checks.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Production проект подключён к main, preview изолированы от production credentials, deploy публикуется только при зелёных обязательных проверках
- [ ] #2 Публичный URL и выбранный домен доступны по HTTPS с редиректом HTTP и корректными security headers; DATABASE_URL установлен из runtime read-only role
- [ ] #3 Миграции и первичный импорт завершены до smoke; production smoke подтверждает карту, фильтры, детали, канал ошибки, API limits и health check
- [ ] #4 Внешний uptime monitor проверяет /api/health и главную страницу, уведомления о недоступности доставляются владельцу без координат и секретов
- [ ] #5 Задокументированы deploy, переменные окружения, логи без query string, стоимость и откат на предыдущий deployment; откат проверен
- [ ] #6 Пользователь принимает опубликованный URL как read-only MVP
<!-- AC:END -->
