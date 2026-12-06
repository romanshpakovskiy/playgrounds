-- Состояние таблицы sites до и после обновления из OpenStreetMap (docs/runbook.md).
-- «Крытые» — объекты, которые фильтр isOutdoorTrainingSite (packages/etl/src/normalize.ts)
-- не должен был пропускать в базу. При изменении фильтра поправить и это условие.
SELECT
  (SELECT count(*) FROM sites) AS sites_total,
  (SELECT count(*) FROM sites WHERE cardinality(equipment) > 0) AS with_equipment,
  (
    SELECT count(*) FROM sites
    WHERE lower(coalesce(source_tags->>'leisure', '')) !~ '(fitness_station|outdoor_gym)'
      AND (
        (source_tags ? 'building' AND lower(source_tags->>'building') <> 'no')
        OR lower(source_tags->>'indoor') = 'yes'
        OR lower(coalesce(source_tags->>'leisure', '')) ~ '(fitness_centre|sports_centre|sports_hall|stadium)'
      )
  ) AS indoor;
