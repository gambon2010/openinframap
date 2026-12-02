-- Fork: the places the search box finds (osm_place): osm_object's places
-- (scripts/osm_object_kinds.py), one named point each. Materialized: the search's name
-- indexes are made on it (web-backend indexes.py). After osm-objects.sql and the
-- objects' load (build/steps.sh).
-- Made again, with what reads it (the search: search.sql, poi.sql, run after this one).
CREATE EXTENSION IF NOT EXISTS unaccent;  -- name_plain
CREATE EXTENSION IF NOT EXISTS pg_trgm;   -- its words' index
DROP MATERIALIZED VIEW IF EXISTS osm_place CASCADE;
CREATE MATERIALIZED VIEW osm_place AS
SELECT oim_object_number(p.osm_id) AS id, oim_imposm_id(p.osm_id) AS osm_id, p.tags ->> 'place' AS type,
       coalesce(p.name, '') AS name, p.tags ->> 'population' AS population,
       -- Its name in lower case without accents, which the search matches ("foret de
       -- haguenau" finds the Forêt de Haguenau).
       lower(unaccent(coalesce(p.name, ''))) AS name_plain,
       -- Its names in other languages, which the search reads (name:en...).
       hstore(ARRAY(SELECT key FROM jsonb_each_text(p.tags) WHERE key LIKE 'name:%'),
              ARRAY(SELECT value FROM jsonb_each_text(p.tags) WHERE key LIKE 'name:%')) AS tags,
       -- The search only needs a point: one inside an area.
       ST_PointOnSurface(p.geometry) AS geometry
  FROM osm_object p
 WHERE 'place' = ANY(p."is")
   -- Places without any name can't be found.
   AND (coalesce(p.name, '') <> '' OR EXISTS (SELECT 1 FROM jsonb_object_keys(p.tags) AS k WHERE k LIKE 'name:%'))
   -- A place mapped both as an area and as a point (same name and type, the point
   -- inside the area) keeps only the point, its label position.
   AND NOT (GeometryType(p.geometry) <> 'POINT' AND EXISTS (
       SELECT 1 FROM osm_object point
        WHERE 'place' = ANY(point."is") AND GeometryType(point.geometry) = 'POINT'
          AND point.tags ->> 'place' = p.tags ->> 'place' AND point.name = p.name AND point.name <> ''
          AND point.geometry && p.geometry AND ST_Intersects(p.geometry, point.geometry)));
CREATE INDEX ON osm_place USING gist (geometry);
CREATE INDEX ON osm_place (substr(name_plain, 1, 20) text_pattern_ops);
CREATE INDEX ON osm_place USING gin (name_plain gin_trgm_ops);
ANALYZE osm_place;
