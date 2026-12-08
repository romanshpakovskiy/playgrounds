-- Состояние таблицы sites до и после обновления из OpenStreetMap (docs/runbook.md).
-- Импорт меняет только видимые площадки из OSM (source = 'osm'). Свои площадки
-- (source = 'user'), замки правок и удаления он не трогает: их числа до и после
-- импорта совпадают. Единственное исключение — удалённые: их становится меньше,
-- когда объект исчез из OSM и ушёл вместе с отметкой удаления.
-- «Крытые» — объекты, которые фильтр isOutdoorTrainingSite (packages/etl/src/normalize.ts)
-- не должен был пропускать в базу. При изменении фильтра поправить и это условие.
SELECT
  count(*) FILTER (WHERE deleted_at IS NULL AND source = 'osm') AS osm_visible,
  count(*) FILTER (WHERE deleted_at IS NULL AND source = 'user') AS own,
  count(*) FILTER (WHERE deleted_at IS NOT NULL) AS deleted,
  count(*) FILTER (WHERE deleted_at IS NULL AND cardinality(locked_fields) > 0) AS locked,
  count(*) FILTER (WHERE deleted_at IS NULL AND cardinality(equipment) > 0) AS with_equipment,
  count(*) FILTER (
    WHERE deleted_at IS NULL
      AND lower(coalesce(source_tags->>'leisure', '')) !~ '(fitness_station|outdoor_gym)'
      AND (
        (source_tags ? 'building' AND lower(source_tags->>'building') <> 'no')
        OR lower(source_tags->>'indoor') = 'yes'
        OR lower(coalesce(source_tags->>'leisure', '')) ~ '(fitness_centre|sports_centre|sports_hall|stadium)'
      )
  ) AS indoor
FROM sites;
