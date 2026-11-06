---
id: TASK-5
title: Добавить API и стартовый UI с e2e
status: To Do
assignee: []
created_date: '2026-11-06T14:30:00Z'
labels:
  - phase-0
  - web
dependencies:
  - TASK-3
priority: medium
type: feature
ordinal: 5000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Добавить nearby API и русскую стартовую страницу с обязательной OSM-атрибуцией.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 API unit-тесты написаны до route и покрывают невалидные параметры
- [ ] #2 Пользовательские строки взяты из i18n-словаря с локалью ru
- [ ] #3 На странице есть ссылка © OpenStreetMap contributors на ODbL
- [ ] #4 lint, typecheck, unit tests и Playwright e2e зелёные
<!-- AC:END -->
