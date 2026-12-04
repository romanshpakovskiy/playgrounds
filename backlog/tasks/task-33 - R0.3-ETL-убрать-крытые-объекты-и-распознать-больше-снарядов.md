---
id: TASK-33
title: 'R0.3 ETL: убрать крытые объекты и распознать больше снарядов'
status: In Review
assignee: []
created_date: '2026-12-03T18:29:00Z'
updated_date: '2026-12-04T12:57:00Z'
labels:
  - data
  - etl
milestone: m-0
dependencies: []
priority: high
ordinal: 33000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Позиция 0.3 роадмапа (docs/roadmap.md). Сузить запрос Overpass и добавить фильтр в нормализации, чтобы в базу не попадали фитнес-клубы и спортзалы. Научить нормализацию разбирать списки через «;» и синонимы тега fitness_station. Уточнение к роадмапу от 2026-12-03: из 15 «шумовых» записей крытые — 9 (sports_centre 7, sports_hall 1, клуб в здании 1); 6 записей с leisure=pitch и sport=fitness — уличные площадки (среди них «Турнік» и точка с fitness_station=yes), они остаются. sport=working_out в Минске не используется (0 объектов) — в запрос не добавляется. Чтобы отфильтрованные записи исчезли из базы, импорт в той же транзакции удаляет записи города, которых нет в непустом снимке OSM (часть TASK-23).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 В таблице sites нет крытых объектов: leisure=sports_centre, sports_hall, fitness_centre, объекты по зданию или indoor=yes — было 9; уличные площадки с leisure=pitch остаются
- [x] #2 Оборудование известно не менее чем у 60 площадок Минска (было 49): списки через «;» и синонимы распознаются, добавлен тип «Скамья для пресса»
- [x] #3 Unit-тесты нормализации, фильтра крытых объектов, запроса Overpass и удаления отсутствующих записей написаны до реализации
- [x] #4 Повторный запуск импорта не увеличивает число строк и не создаёт дублей; записи, которых нет в снимке OSM, удаляются только при непустом снимке и в одной транзакции с загрузкой
- [x] #5 pnpm lint, pnpm typecheck, pnpm test зелёные; интеграционные тесты PostGIS проходят на тестовой базе; e2e карты проходит
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Тесты (раньше кода): normalize.test.ts — списки через «;», синонимы, фильтр крытых объектов; overpass.test.ts — новый вид запроса; etl.test.ts — фильтрация и передача списка в удаление; db sites.test.ts и integration — удаление отсутствующих записей; shared index.test.ts — метка нового типа. 2. shared/equipment.ts: синонимы и тип sit_up_bench; i18n — метка. 3. etl: isOutdoorTrainingSite, разбор списков, запрос. 4. db: deleteSitesMissingFromSnapshot. 5. etl.ts: непустой снимок → транзакция upsert + delete. 6. Прогнать проверки, импорт дважды, посчитать шум и оборудование.
<!-- SECTION:PLAN:END -->

## Comments

<!-- COMMENTS:BEGIN -->
created: 2026-12-04T12:57:00Z

---

Лист приёмки — docs/acceptance.md, раздел «TASK-33».

---
<!-- COMMENTS:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Тесты написаны раньше кода и в первом прогоне падали (29 в etl, 1 в db). Сделано: packages/shared/src/equipment.ts — список через «;» разбирается, добавлены синонимы (horizontal_ladder, stall_bars, vertical_ladder, push-up, sit-up, situps, «турник», «брусья», «кольца», «рукоход», «лесенка», «шведская стенка») и новый тип снаряда sit_up_bench («Скамья для пресса», метка в i18n); packages/etl/src/normalize.ts — isOutdoorTrainingSite (фитнес-клубы, залы, стадионы, здания и indoor=yes отсеиваются; fitness_station и outdoor_gym остаются всегда; городки с leisure=pitch остаются); packages/etl/src/overpass.ts — запрос не тянет крытые leisure-значения и ловит sport=working_out; packages/db/src/queries/sites.ts — deleteSitesMissingFromSnapshot (пустой снимок отклоняется); packages/etl/src/etl.ts — загрузка и удаление пропавших записей в одной транзакции, пустой снимок не трогает базу; packages/etl/src/cli.ts — закрывает пул соединений (раньше процесс не завершался) и печатает число удалённых. Проверено 2026-12-03: lint и typecheck чистые; unit — shared 31, etl 37, db 18 (+3 интеграционных на playgrounds_test), web 132; e2e 37/37 три раза подряд (у теста состояния загрузки увеличено ожидание — он зависел от скорости внешнего сервера стиля); импорт: 323 → 315 площадок, удалено 8 крытых объектов, второй запуск «removed 0», число строк равно числу external_id; крытых объектов 0; оборудование известно у 62 площадок (было 49): турник 34, брусья 16, рукоход 6, скамья для пресса 5, шведская стенка 4, брусья для отжиманий 1. Ответы Overpass 502 и XML оставили базу нетронутой. Документы: спецификация 0003 (раздел 5), роадмап 0.3 и история изменений, комментарий в TASK-23.
<!-- SECTION:FINAL_SUMMARY:END -->
