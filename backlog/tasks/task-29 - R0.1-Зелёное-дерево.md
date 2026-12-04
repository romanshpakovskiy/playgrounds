---
id: TASK-29
title: R0.1 Зелёное дерево
status: In Review
assignee: []
created_date: '2026-12-03T16:58:00Z'
updated_date: '2026-12-04T12:57:00Z'
labels:
  - web
milestone: m-0
dependencies: []
priority: high
ordinal: 29000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Позиция 0.1 роадмапа (docs/roadmap.md). Привести дерево к зелёному состоянию: lint, typecheck, unit-тесты и сборка проходят. Включает решения по трём незавершённым задачам: TASK-28 — сократить объём и довести до зелёного минимальными правками; TASK-14 — сократить до 3D-зданий; TASK-15 — перенести незакрытые критерии в задачу фазы 1. До коммита (позиция 0.4) работа идёт на ветке pilot/pull-up-game.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 pnpm lint, pnpm typecheck, pnpm test и pnpm build зелёные локально — вывод команд приложен в итогах задачи
- [x] #2 Три падающих e2e-теста карты (геолокация, состояние загрузки) привязаны к задаче фазы 1 с пометкой либо исправлены
- [x] #3 TASK-14, TASK-15 и TASK-28 приведены в порядок по решениям роадмапа: объём сокращён через CLI, ни одна не остаётся в работе без активной работы
- [x] #4 Незакрытая часть TASK-28 вынесена в отдельную задачу с зависимостями
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Сократить объём TASK-28 до персонажа по листу, живую анимацию вынести в TASK-30. 2. TASK-14 сократить до 3D-зданий; TASK-15 перевести в To Do с зависимостью от TASK-31 (R1.7). 3. Разработка: типы CharacterFigure.tsx (noUncheckedIndexedAccess, exactOptionalPropertyTypes, null в минах) и прокидывание clipPrefix из BarScene; unit-тесты фигуры и сцены под новые пропорции; e2e карты — обработка диалога до клика и управляемая задержка ответа API; e2e игры — атрибуты внешности мальчика вместо «Кругляша». 4. Критик: lint, typecheck, unit, build, все e2e; скриншоты /game на 360×800 и 1440×900 в двух темах.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Роли architect, developer и critic выполняет основная сессия по их определениям в .zcode/agents: в сессии, открытой вне проекта, они не загружаются как агенты. Ветка pilot/pull-up-game до коммита в позиции 0.4.
<!-- SECTION:NOTES:END -->

## Comments

<!-- COMMENTS:BEGIN -->
created: 2026-12-04T12:57:00Z

---

Лист приёмки — docs/acceptance.md, раздел «TASK-29» (добавлен 2026-12-04).

---
<!-- COMMENTS:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Локально 2026-12-03. Было: 30 ошибок типов, 5 падающих unit-тестов, 4 падающих e2e (3 в e2e/map.spec.ts, 1 в e2e/game.spec.ts). Стало: pnpm lint — 0 проблем; pnpm typecheck — без ошибок; pnpm test — shared 30, db 15 (2 интеграционных пропущены), etl 11, web 132 — 188 прошло, 0 падает; pnpm build — Next.js 16.4.5 собрал 5 маршрутов; pnpm test:e2e — 37/37 (игра 20, карта 14, home 3). Причины падений: тесты фигуры и сцены описывали пропорции «Кругляша» и удалённый FIGURE.limb; e2e карты ждали диалог после клика, который не завершается, пока диалог открыт, и ловили слишком быстрое состояние загрузки; e2e игры проверял атрибуты старой внешности. Файлы: apps/web/app/game/CharacterFigure.tsx, BarScene.tsx, figure.test.ts, scene.test.ts; apps/web/e2e/map.spec.ts, game.spec.ts; docs/specs/0003 (решение по TASK-14). Задачи: TASK-28 сокращена до персонажа по листу и в In Review (9/9); TASK-14 сокращена до 3D-зданий (2/2); TASK-15 переведена в To Do и зависит от TASK-31; созданы TASK-30 (живая анимация, зависит от TASK-28) и TASK-31 (R1.7). Ничего не закоммичено — коммит в позиции 0.4.
<!-- SECTION:FINAL_SUMMARY:END -->
