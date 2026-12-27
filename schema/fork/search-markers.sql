-- Fork: what the search box finds by a number on a road or a railway
-- (docs/plans/archive/search-codes-addresses.md, part A; web-backend search/markers.py): road
-- distance markers ("D 422 PR 12"), railway kilometre points ("PK 412.3"), level
-- crossings ("PN 42") and motorway exits ("A 35 sortie 4"), from osm_numbered_point
-- (scripts/osm_markers.py). Each with its road or line: its own when it says it, else
-- the nearest numbered road or railway (osm_ref_way) within a few metres; its number as
-- a value; its commune; the words a search matches.
--
-- Run after osm-objects.sql's tables are filled and extra.sql (the communes). Safe to
-- run more than once.

CREATE EXTENSION IF NOT EXISTS unaccent;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- How near a road or a railway a point must be to be on it (real metres: markers
-- stand beside the road, exits on the junction's slip road).
CREATE OR REPLACE FUNCTION oim_marker_reach() RETURNS double precision
LANGUAGE sql IMMUTABLE AS $$ SELECT 40.0 $$;

-- A number as mapped ("412.3", "025,259", "12") as a value, None if it isn't one.
CREATE OR REPLACE FUNCTION oim_marker_value(number text) RETURNS real
LANGUAGE sql IMMUTABLE AS $$
    SELECT replace(substring(number from '^\s*(\d+(?:[.,]\d+)?)'), ',', '.')::real
$$;

-- A road's number as a key, however written ("D 422", "d422", "RN 4", "N4": "d422",
-- "n4"): the stored roads' and the typed ones' (web-backend search/markers.py).
CREATE OR REPLACE FUNCTION oim_road_key(road text) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
    SELECT regexp_replace(lower(regexp_replace(road, '\s', '', 'g')), '^r(?=[adnm])', '')
$$;

-- A clicked road's or railway's pieces, by its number (web-backend background/whole.py).
CREATE INDEX IF NOT EXISTS osm_ref_way_number ON osm_ref_way (kind, oim_road_key(ref));

-- The communes cut small, for a fast point-in-commune (as search-places.sql: Paris,
-- Lyon and Marseille whole).
CREATE TEMP TABLE marker_commune AS
SELECT name, ST_Subdivide(geometry, 256) AS geometry
  FROM extra.commune WHERE NOT extra.is_arrondissement(code);
CREATE INDEX ON marker_commune USING gist (geometry);
ANALYZE marker_commune;

-- Each point with its road or line: a distance marker's own road, else the nearest
-- numbered road (an exit: a motorway first); a railway point's nearest line.
CREATE TEMP TABLE marker_on AS
SELECT m.osm_id, m.kind, m.number, m.name, m.geometry,
       coalesce(m.road, road.ref) AS road, line.ref AS line_code, line.name AS line_name
  FROM osm_numbered_point m
       LEFT JOIN LATERAL (
           SELECT w.ref FROM osm_ref_way w
            WHERE m.kind IN ('road_marker', 'motorway_exit') AND m.road IS NULL AND w.kind = 'road'
              AND ST_DWithin(w.geometry, m.geometry, oim_marker_reach() * oim_max_stretch())
              AND ST_DWithin(w.geometry, m.geometry, oim_units(oim_marker_reach(), m.geometry))
            ORDER BY (m.kind = 'motorway_exit' AND w.ref LIKE 'A %') DESC, w.geometry <-> m.geometry
            LIMIT 1) road ON true
       LEFT JOIN LATERAL (
           SELECT w.ref, w.name FROM osm_ref_way w
            WHERE m.kind IN ('rail_marker', 'level_crossing') AND w.kind = 'railway'
              AND ST_DWithin(w.geometry, m.geometry, oim_marker_reach() * oim_max_stretch())
              AND ST_DWithin(w.geometry, m.geometry, oim_units(oim_marker_reach(), m.geometry))
            ORDER BY (w.name IS NOT NULL) DESC, w.geometry <-> m.geometry
            LIMIT 1) line ON true;
ANALYZE marker_on;

DROP TABLE IF EXISTS search_marker;
CREATE TABLE search_marker AS
SELECT m.kind, m.road, m.number, oim_marker_value(m.number) AS value, m.name,
       m.line_code, m.line_name, c.name AS town,
       -- Its road without spaces ("d422") and its line's, exit's and town's words, in
       -- lower case without accents.
       oim_road_key(m.road) AS road_key,
       lower(unaccent(concat_ws(' ', m.line_name, m.line_code, m.name, c.name))) AS words,
       ST_Transform(m.geometry, 4326) AS geometry
  FROM marker_on m
       LEFT JOIN LATERAL (SELECT c.name FROM marker_commune c
                           WHERE c.geometry && m.geometry AND ST_Intersects(c.geometry, m.geometry)
                           LIMIT 1) c ON true;

CREATE INDEX search_marker_road ON search_marker (kind, road_key, value);
CREATE INDEX search_marker_value ON search_marker (kind, value);
CREATE INDEX search_marker_words ON search_marker USING gin (words gin_trgm_ops);
CREATE INDEX search_marker_geometry ON search_marker USING gist (geometry);
ANALYZE search_marker;
