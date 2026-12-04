---
id: TASK-21
title: Добавить канал Сообщить об ошибке без записи в OSM
status: To Do
assignee: []
created_date: '2026-11-19T21:26:00Z'
updated_date: '2026-11-19T21:29:00Z'
labels:
  - release
  - web
  - docs
dependencies:
  - TASK-18
documentation:
  - docs/decisions/0004-read-only-mvp-release-platform.md
  - docs/specs/0003-release-ci-osm-sync.md
priority: medium
type: feature
ordinal: 21000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Для read-only MVP рекомендованы ссылка на исходный объект OSM и предзаполненная пользователем GitHub issue после явного submit. Приложение не должно автоматически менять OSM или локально перезаписывать данные.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 В деталях площадки доступна кнопка Сообщить об ошибке и ссылка на исходный объект OSM по external_id; канал работает на desktop и mobile
- [ ] #2 Предзаполненное обращение содержит только public external_id, выбранную категорию и текст пользователя, но не геолокацию устройства, IP или скрытые координаты пользователя
- [ ] #3 Созданы issue template и краткая политика модерации, приватности и ручного исправления источника; публикация обращения происходит только после действия пользователя
- [ ] #4 Задокументировано, что исправление сначала попадает в OSM и затем в приложение через успешную синхронизацию; автоматических записей в OSM и скрытых локальных override нет
- [ ] #5 E2e проверяет формирование ссылок и отсутствие нового write API; OSM/ODbL-атрибуция сохранена
<!-- AC:END -->
