---
id: TASK-15
title: Реализовать адаптивный UI и UX
status: To Do
assignee: []
created_date: '2026-11-11T12:18:00Z'
updated_date: '2026-12-03T18:11:00Z'
labels:
  - phase-2
  - web
dependencies:
  - TASK-31
priority: medium
ordinal: 15000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Трансформация интерфейса из статичной страницы в полноценное адаптивное приложение. Включает: переход на full-screen layout, создание ResponsivePanel (BottomSheet/Sidebar), переработку фильтров в вид пилюль, добавление кнопки 'Моё местоположение' и панели деталей объекта.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 На viewport 360x800, 768x1024 и 1440x900 карта занимает доступный экран без горизонтального overflow; mobile BottomSheet и desktop Sidebar не перекрывают критические controls и OSM-атрибуцию
- [ ] #2 Фильтры-пилюли, сброс, выбор площадки, панель деталей и закрытие панелей работают на touch/desktop; панель использует только реальные данные выбранного SiteSummary без fallback с координатами 0,0
- [ ] #3 Кнопка Моё местоположение запрашивает разрешение только по действию пользователя и имеет e2e для success, denied и unsupported; координаты устройства не попадают в console/application logs
- [ ] #4 Все новые пользовательские строки вынесены в i18n, интерактивные элементы имеют accessible names и keyboard focus, debug console.log событий карты удалены
- [ ] #5 pnpm lint, typecheck, unit test и production build зелёные; Playwright desktop/mobile покрывает панели, фильтры, выбор реальной площадки и геолокацию
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Layout Foundation (globals.css, app-shell). 2. Component Implementation (ResponsivePanel, SiteDetails, MapControls, redesigned EquipmentFilter). 3. Map Integration (Sizing, UIContext, a la 'My Location'). 4. Polish & Verify (animations, viewport tests).
<!-- SECTION:PLAN:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: architect
created: 2026-11-19T21:27:00Z

---

Architect audit 2026-11-20: текущий typecheck падает в MapView.tsx (fallback selectedSite не соответствует SiteSummary) и ResponsivePanel.tsx (ReactNode должен быть type-only import). До исправления и перечисленных проверок задачу нельзя переводить в Done.

---

created: 2026-12-03T18:11:00Z

---

2026-12-03, роадмап раздел 16 пункт 3 (решение пользователя): пять критериев задачи переносятся в TASK-31 «R1.7 Закрытие TASK-15» фазы 1, где интерфейс панели и списков переделывается под список ближайших. Реализация уже в коде. Три падавших e2e-теста карты исправлены в TASK-29. Эта задача закрывается после принятия TASK-31.

---
<!-- COMMENTS:END -->
