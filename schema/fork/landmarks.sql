-- Fork: the landmarks to find your way by (docs/plans/archive/landmarks.md): peaks and
-- passes, and what stands 50 m or more (masts, towers, steeples, water towers,
-- lighthouses), each with the zoom it shows from. Drawn by Tegola's landmarks map
-- (tegola/layers.fork.yml). The amateur repeaters are extra data (extra.repeater_site).
--
-- After the import, osm-objects.sql's tables filled (scripts/osm_objects.py), the peaks'
-- missing altitudes (web-backend terrain/peak_heights.py) and extra.sql (the ANFR's
-- radio supports); run by the build and rebuild-sql.sh.

-- A height as mapped ("120", "120 m", "120.5"), in metres; null for another unit, or one
-- past the most (a mistake: the highest of all would hide every peak around).
CREATE OR REPLACE FUNCTION oim_mapped_metres(height text, most float) RETURNS float
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
    SELECT CASE WHEN metres <= most THEN metres END
      FROM (SELECT substring(height FROM '^\s*([0-9]+(?:\.[0-9]+)?)\s*m?\s*$')::float AS metres) read
$$;
-- The highest a peak (Mont Blanc: 4,806 m), a tower (Rosnay's masts: 357 m) and a water
-- tower can be (one had its altitude as its height).
CREATE OR REPLACE FUNCTION oim_highest_peak() RETURNS float LANGUAGE sql IMMUTABLE AS $$ SELECT 4850.0 $$;
CREATE OR REPLACE FUNCTION oim_tallest_tower() RETURNS float LANGUAGE sql IMMUTABLE AS $$ SELECT 360.0 $$;
CREATE OR REPLACE FUNCTION oim_tallest_water_tower() RETURNS float LANGUAGE sql IMMUTABLE AS $$ SELECT 100.0 $$;

-- What's tall enough to see from afar (metres), and the zoom it shows from.
CREATE OR REPLACE FUNCTION oim_tower_zoom(height float) RETURNS integer LANGUAGE sql IMMUTABLE AS $$
    SELECT CASE WHEN height >= 100 THEN 8 WHEN height >= 50 THEN 10 END
$$;

-- The zoom a peak shows from, by how far the nearest higher one is (metres; null: none):
-- zoomed out only those that dominate, else 23,000 peaks are a carpet.
CREATE OR REPLACE FUNCTION oim_peak_zoom(to_higher float) RETURNS integer LANGUAGE sql IMMUTABLE AS $$
    SELECT CASE WHEN to_higher IS NULL OR to_higher >= 50000 THEN 6
                WHEN to_higher >= 20000 THEN 8
                WHEN to_higher >= 8000 THEN 10
                WHEN to_higher >= 3000 THEN 11
                ELSE 13 END
$$;
CREATE OR REPLACE FUNCTION oim_pass_zoom() RETURNS integer LANGUAGE sql IMMUTABLE AS $$ SELECT 12 $$;

DROP TABLE IF EXISTS landmark;
CREATE TABLE landmark (
    id serial PRIMARY KEY,
    kind text NOT NULL,              -- peak, volcano, pass; mast, tower, steeple, water_tower, lighthouse
    name text,
    metres real,                     -- a peak's altitude, a tower's height
    from_terrain boolean NOT NULL DEFAULT false,  -- the altitude isn't mapped: the terrain's there
    operator text,
    from_zoom smallint NOT NULL,
    geometry geometry(Point, 3857) NOT NULL
);

-- Peaks and passes --------------------------------------------------------------

CREATE TEMP TABLE height_point AS
SELECT row_number() OVER () AS id, w.kind, w.type, w.name, w.geometry,
       coalesce(oim_mapped_metres(w.ele, oim_highest_peak()), h.metres) AS metres,
       oim_mapped_metres(w.ele, oim_highest_peak()) IS NULL AS from_terrain
  FROM osm_named_way w LEFT JOIN osm_peak_height h USING (osm_id)
 WHERE w.kind IN ('peak', 'pass') AND GeometryType(w.geometry) = 'POINT';
CREATE INDEX ON height_point USING gist (geometry) WHERE kind = 'peak';
ANALYZE height_point;

INSERT INTO landmark (kind, name, metres, from_terrain, from_zoom, geometry)
SELECT CASE WHEN p.type = 'volcano' THEN 'volcano' ELSE 'peak' END, p.name, p.metres,
       p.from_terrain AND p.metres IS NOT NULL,
       -- One whose altitude isn't known at all can't dominate.
       CASE WHEN p.metres IS NULL THEN oim_peak_zoom(0) ELSE oim_peak_zoom(higher.away) END, p.geometry
  FROM height_point p
       LEFT JOIN LATERAL (
           SELECT oim_metres(h.geometry <-> p.geometry, p.geometry) AS away FROM height_point h
            WHERE h.kind = 'peak' AND (h.metres, h.id) > (p.metres, p.id)
            ORDER BY h.geometry <-> p.geometry LIMIT 1) higher ON true
 WHERE p.kind = 'peak'
UNION ALL
SELECT 'pass', name, metres, from_terrain AND metres IS NOT NULL, oim_pass_zoom(), geometry
  FROM height_point WHERE kind = 'pass';

-- Towers ------------------------------------------------------------------------

-- OpenStreetMap's, whatever their height: one without may have the ANFR's.
CREATE TEMP TABLE osm_tall AS
SELECT row_number() OVER () AS id, t.kind, t.tags -> 'name' AS name, t.tags -> 'operator' AS operator,
       oim_mapped_metres(t.tags -> 'height', CASE WHEN t.kind = 'water_tower' THEN oim_tallest_water_tower()
                                                  ELSE oim_tallest_tower() END) AS height,
       string_to_array(replace(t.tags -> 'ref:FR:ANFR', ' ', ''), ';') AS supports,
       ST_Centroid(t.geometry) AS geometry
  FROM (SELECT CASE WHEN tags -> 'tower:type' IN ('bell_tower', 'minaret') THEN 'steeple'
                    WHEN type = 'mast' THEN 'mast' ELSE 'tower' END AS kind, tags, geometry
          FROM osm_mast
         -- Stadium lights and signs: never the ANFR's supports, nor landmarks.
         WHERE coalesce(tags -> 'tower:type', '') NOT IN ('lighting', 'advertising')
        UNION ALL SELECT 'water_tower', tags, geometry FROM osm_water_tower
        UNION ALL
        SELECT 'lighthouse', (SELECT hstore(array_agg(key), array_agg(value)) FROM jsonb_each_text(to_jsonb(tags))),
               point
          FROM osm_object WHERE tags ->> 'man_made' = 'lighthouse') t;
CREATE INDEX ON osm_tall USING gist (geometry);
ANALYZE osm_tall;

-- What an ANFR support is, by its nature; null: a building, a silo or a bridge, no
-- landmark by its antenna's height.
CREATE OR REPLACE FUNCTION oim_support_kind(nature text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
    SELECT CASE WHEN nature ILIKE 'pylône%' OR nature ILIKE 'mât%' OR nature = 'Fût' THEN 'mast'
                WHEN nature IN ('Tour hertzienne', 'Tour de contrôle', 'Sémaphore') THEN 'tower'
                WHEN nature LIKE 'Château d''eau%' THEN 'water_tower'
                WHEN nature = 'Monument religieux' THEN 'steeple'
                WHEN nature = 'Phare' THEN 'lighthouse' END
$$;
-- OpenStreetMap and the ANFR may call one structure a mast and a tower.
CREATE OR REPLACE FUNCTION oim_tall_sort(kind text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
    SELECT CASE WHEN kind IN ('mast', 'tower') THEN 'mast or tower' ELSE kind END
$$;
-- How far from OpenStreetMap's place the ANFR's may put it, and how far apart two
-- supports of one structure (metres).
CREATE OR REPLACE FUNCTION oim_support_reach() RETURNS float LANGUAGE sql IMMUTABLE AS $$ SELECT 100.0 $$;
CREATE OR REPLACE FUNCTION oim_same_tower() RETURNS float LANGUAGE sql IMMUTABLE AS $$ SELECT 30.0 $$;

-- The ANFR's tall supports, each with the tower of OpenStreetMap's it stands for: the
-- one naming it, else the nearest of its sort that isn't of another height.
CREATE TEMP TABLE anfr_tall AS
SELECT s.kind, s.height, s.operator, s.geometry, coalesce(named.id, near.id) AS osm
  FROM (SELECT oim_support_kind(nature) AS kind, height, support, geometry,
               array_to_string(operators, ', ') AS operator
          FROM extra.radio_site WHERE oim_tower_zoom(height) IS NOT NULL AND height <= oim_tallest_tower()) s
       LEFT JOIN LATERAL (SELECT o.id FROM osm_tall o
                           WHERE s.support::text = ANY(o.supports)
                             AND ST_DWithin(o.geometry, s.geometry, oim_units(1000, s.geometry))
                           LIMIT 1) named ON true
       LEFT JOIN LATERAL (SELECT o.id FROM osm_tall o
                           WHERE oim_tall_sort(o.kind) = oim_tall_sort(s.kind)
                             AND ST_DWithin(o.geometry, s.geometry, oim_units(oim_support_reach(), s.geometry))
                             AND (o.height IS NULL OR abs(o.height - s.height) <= s.height / 4)
                           ORDER BY o.geometry <-> s.geometry LIMIT 1) near ON true
 WHERE s.kind IS NOT NULL;

INSERT INTO landmark (kind, name, metres, operator, from_zoom, geometry)
WITH tall AS (
    SELECT o.kind, o.name, coalesce(o.height, a.height) AS height, coalesce(o.operator, a.operator) AS operator,
           o.geometry, true AS mapped
      FROM osm_tall o
           LEFT JOIN (SELECT osm, max(height) AS height, min(operator) AS operator
                        FROM anfr_tall GROUP BY osm) a ON a.osm = o.id
    UNION ALL
    SELECT kind, NULL, height, operator, geometry, false FROM anfr_tall WHERE osm IS NULL
), grouped AS (
    SELECT tall.*, ST_ClusterDBSCAN(geometry, eps := oim_same_tower() * oim_max_stretch(), minpoints := 1)
                       OVER (PARTITION BY oim_tall_sort(kind)) AS one
      FROM tall WHERE oim_tower_zoom(height) IS NOT NULL
)
-- One mark for a structure mapped twice: OpenStreetMap's, the tallest.
SELECT DISTINCT ON (oim_tall_sort(kind), one)
       kind, name, height, nullif(operator, ''), oim_tower_zoom(height), geometry
  FROM grouped
 ORDER BY oim_tall_sort(kind), one, mapped DESC, height DESC;

CREATE INDEX landmark_geometry ON landmark USING gist (geometry);
ANALYZE landmark;
