---
id: TASK-31
title: 'R1.7 Закрытие TASK-15: адаптивный интерфейс'
status: To Do
assignee: []
created_date: '2026-12-03T18:11:00Z'
labels:
  - web
dependencies:
  - TASK-29
priority: medium
ordinal: 31000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Позиция 1.7 роадмапа (docs/roadmap.md, фаза 1 «Ближайшие площадки»). Довести и принять незакрытые критерии TASK-15 «Реализовать адаптивный UI и UX» в новых экранах фазы 1: список ближайших, страница площадки, панели. Реализация TASK-15 уже в коде (ResponsivePanel, SiteDetails, MapControls, EquipmentFilter, кнопка «Моё местоположение»); три падавших e2e-теста карты исправлены в TASK-29. После принятия этой задачи TASK-15 закрывается.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 На viewport 360x800, 768x1024 и 1440x900 карта занимает доступный экран без горизонтального overflow; mobile BottomSheet и desktop Sidebar не перекрывают критические controls и OSM-атрибуцию
- [ ] #2 Фильтры-пилюли, сброс, выбор площадки, панель деталей и закрытие панелей работают на touch/desktop; панель использует только реальные данные выбранной SiteSummary без fallback с координатами 0,0
- [ ] #3 Кнопка Моё местоположение запрашивает разрешение только по действию пользователя и имеет e2e для success, denied и unsupported; координаты устройства не попадают в console/application logs
- [ ] #4 Все новые пользовательские строки вынесены в i18n, интерактивные элементы имеют accessible names и keyboard focus, debug console.log событий карты удалены
- [ ] #5 pnpm lint, typecheck, unit test и production build зелёные; Playwright desktop/mobile покрывает панели, фильтры, выбор реальной площадки и геолокацию
<!-- AC:END -->
