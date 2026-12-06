# ADR 0003 — Векторные тайлы OpenFreeMap

## Контекст

Фаза 1 использовала растровые тайлы OpenStreetMap (`tile.openstreetmap.org`). Они мылятся на Retina, не поддерживают 3D-здания и ограничены политикой public tile server. Для качества и будущих 3D-фич нужна векторная подложка без API-ключа на пилоте.

## Решение

- Базовая подложка карты — векторный стиль **OpenFreeMap liberty**: `https://tiles.openfreemap.org/styles/liberty`.
- MapLibre GL загружает стиль по URL напрямую (`map.style = vectorStyleUrl`).
- Источник данных — OpenStreetMap; атрибуция `OpenFreeMap © OpenMapTiles Data from OpenStreetMap` добавляется автоматически в атрибьюшн-контрол MapLibre.
- В подвале страницы сохранена явная атрибуция `© OpenStreetMap contributors` и `OpenFreeMap` со ссылкой на ODbL.

## Обоснование

- OpenFreeMap: без API-ключа, без лимитов, MIT, данные OSM.
- Векторные тайлы дают чёткий текст в любом DPI, поворот подписей и возможность `fill-extrusion` для 3D-зданий.
- Нет новой runtime-зависимости; меняется только URL стиля.

## Последствия

- Карта зависит от доступности `tiles.openfreemap.org`; для production стоит рассмотреть self-hosting или коммерческий провайдер с SLA.
- ADR 0002 остаётся в силе для выбора MapLibre GL; этот ADR уточняет источник тайлов.
- 3D-рельеф и здания вынесены в TASK-14 (terrain + fill-extrusion).
- Правило координат `(lon, lat)` не меняется.
