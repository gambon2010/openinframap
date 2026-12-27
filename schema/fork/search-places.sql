-- Fork: the streets, waterways, lakes, bridges, tunnels, peaks, passes and natural
-- features (forests, glaciers, valleys, cliffs, caves, springs) the search box finds (web-backend search/streets.py), from osm_named_way's pieces
-- (scripts/osm_named_ways.py), as Nominatim makes them: a street is the touching pieces
-- of one name in one commune ("Rue de la Gare, Molsheim": one result, not its eight
-- pieces; another Rue de la Gare in the same commune that doesn't touch it, another),
-- a river the touching pieces of one name (the Rhine, one result), a bridge or tunnel
-- the pieces on or in it that it names ("Pont de Normandie", "Tunnel du Mont-Blanc":
-- not every road over a stream), a lake its water, a peak or pass its point with its
-- altitude. Each with where it is (its commune: France's, extra.commune; else the
-- nearest town), a point, its extent (the map fits it) and its whole shape
-- (search_place_shape: lit when it's picked or clicked, web-backend background/whole.py).
-- And each commune's town
-- hall (search_town_hall), where the search places its elected officials.
--
-- A table, made of temp tables (a materialized view can't read them), made again whole
-- by this file. After extra.sql (the communes) and places.sql (the towns); run by the
-- build and rebuild-sql.sh after search.sql.

CREATE EXTENSION IF NOT EXISTS unaccent;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- How far apart (real metres) two pieces of one name may be and still be one street
-- or river: across an unnamed roundabout or level crossing, or the two carriageways of
-- a dual road (Molsheim's Rue de la Gare: 81 m; the Pont de Normandie's carriageways:
-- 8 m); two streets of one name in one commune (the villages of a merged commune) are
-- further apart. Nominatim merges a street's pieces by name and area whatever the gap.
CREATE OR REPLACE FUNCTION oim_piece_gap() RETURNS float LANGUAGE sql IMMUTABLE AS $$ SELECT 100.0 $$;
-- The same for a bridge's or tunnel's pieces (the Pont de Normandie's middle span is
-- tagged apart: 860 m between its two ends) and a river's (where it crosses a lake or
-- a stretch has no name), and how near a road of a bridge's name is its approach, not
-- a street of its own: two bridges or rivers of one name ("Pont Neuf") are further
-- apart.
CREATE OR REPLACE FUNCTION oim_wide_gap() RETURNS float LANGUAGE sql IMMUTABLE AS $$ SELECT 1000.0 $$;
-- The same for a river's or canal's pieces, which can be kilometres apart (the Seine
-- in Paris: 2 km); further, they're two rivers. The Rhine stays in stretches in a
-- region that stops at it (France's extract leaves out the German ones: 18 to 46 km).
CREATE OR REPLACE FUNCTION oim_river_gap() RETURNS float LANGUAGE sql IMMUTABLE AS $$ SELECT 3000.0 $$;

-- Names that say a road, railway or canal on a bridge is the bridge itself, or one in
-- a tunnel the tunnel ("Pont de Normandie", "Viaduc de Millau", "Tunnel du Fréjus"):
-- the name starts with the word. A bridge or tunnel with its own name (bridge:name,
-- tunnel:name) is one whatever its road's name.
CREATE OR REPLACE FUNCTION oim_names_structure(structure text, name text) RETURNS boolean
LANGUAGE sql IMMUTABLE AS $$
    SELECT CASE structure
        WHEN 'bridge' THEN name ~* '^(pont|ponts|viaduc|passerelle|pont-canal|aqueduc|bridge|br[üu]cke|viadukt|ponte|puente)\M'
        WHEN 'tunnel' THEN name ~* '^(tunnel|souterrain|tranch[ée]e couverte|galerie|tunel)\M'
        ELSE false END
$$;

-- The names a search matches exactly besides the whole: each language's part ("Le Rhin
-- / Rhein": "le rhin", "rhein") and each without its article ("rhin"), in lower case
-- without accents. "rhin" finds the Rhine as exactly as a stream named "Rhin".
CREATE OR REPLACE FUNCTION oim_name_variants(name text) RETURNS text[]
LANGUAGE sql IMMUTABLE AS $$
    SELECT array_agg(DISTINCT variant)
      FROM (SELECT trim(part) AS part
              FROM regexp_split_to_table(lower(unaccent(name)), '\s+/\s+') AS part) parts
           CROSS JOIN LATERAL (VALUES (part), (regexp_replace(part, '^((les|le|la)\s+|l'')', ''))) v(variant)
     WHERE variant <> ''
$$;

-- What sort of street or water a group is: its most important piece's ("Rue X" with a
-- residential and a service piece: residential). Lower first.
CREATE OR REPLACE FUNCTION oim_piece_rank(kind text, type text) RETURNS integer
LANGUAGE sql IMMUTABLE AS $$
    SELECT coalesce(array_position(CASE kind
        WHEN 'street' THEN ARRAY['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified',
                                 'residential', 'living_street', 'pedestrian', 'road', 'busway', 'service',
                                 'motorway_link', 'trunk_link', 'primary_link', 'secondary_link', 'tertiary_link',
                                 'cycleway', 'track', 'bridleway', 'footway', 'path', 'steps', 'via_ferrata']
        WHEN 'waterway' THEN ARRAY['river', 'canal', 'stream', 'drain', 'ditch']
        ELSE ARRAY[]::text[] END, type), 99)
$$;

-- The communes cut small, for a fast point-in-commune; Paris, Lyon and Marseille whole,
-- not their arrondissements (extra.is_arrondissement): one Rue de Rivoli, in
-- Paris.
CREATE TEMP TABLE commune_part AS
SELECT code, name, ST_Subdivide(geometry, 256) AS geometry
  FROM extra.commune WHERE NOT extra.is_arrondissement(code);
CREATE INDEX ON commune_part USING gist (geometry);
ANALYZE commune_part;

-- Each piece with a point on it and the commune that point is in.
CREATE TEMP TABLE piece AS
SELECT w.*, c.code AS commune, c.name AS commune_name
  FROM (SELECT osm_id, name, kind, type, structure, structure_name, ele, geometry,
               ST_PointOnSurface(geometry) AS point
          FROM osm_named_way) w
       LEFT JOIN LATERAL (SELECT c.code, c.name FROM commune_part c
                           WHERE c.geometry && w.point AND ST_Intersects(c.geometry, w.point)
                           LIMIT 1) c ON true;
ANALYZE piece;

-- The pieces grouped, each group what one result is: its name, kind, sort, commune,
-- and the cluster of touching pieces (DBSCAN within oim_piece_gap; the region's
-- widest stretch, read once, turns metres into map units).
CREATE TEMP TABLE grouped AS
WITH member AS (
    -- Streets and their squares, by name and commune; not a road named for the bridge
    -- or tunnel it's on (the Pont de Normandie: a bridge, below).
    SELECT name, 'street' AS kind, type, commune, commune_name, NULL::text AS ele, geometry, point,
           lower(name) || '|' || coalesce(commune, '') AS partition
      FROM piece WHERE kind = 'street' AND NOT coalesce(oim_names_structure(structure, name), false)
    UNION ALL
    -- Rivers, canals, streams, and lakes: by name, across communes; a river's line and
    -- the water between its banks together (the Loire is both).
    SELECT name, kind, type, commune, commune_name, NULL, geometry, point,
           lower(name) || CASE WHEN type IN ('river', 'canal') THEN '|river' ELSE '|water' END
      FROM piece WHERE kind IN ('waterway', 'water')
    UNION ALL
    -- Forests, glaciers, valleys, cliffs: the pieces of one name together (a forest is
    -- many woods of its name); caves and springs, points, stand alone (below).
    SELECT name, kind, type, commune, commune_name, NULL, geometry, point, lower(name) || '|nature'
      FROM piece WHERE kind = 'nature' AND ST_Dimension(geometry) > 0
    UNION ALL
    -- Bridges and tunnels: their outlines, and the lines on or in them they name.
    SELECT coalesce(structure_name, name), coalesce(structure, kind), NULL, commune, commune_name, NULL,
           geometry, point, lower(coalesce(structure_name, name)) || '|' || coalesce(structure, kind)
      FROM piece
     WHERE kind = 'bridge'
        OR (structure IS NOT NULL AND (structure_name IS NOT NULL OR oim_names_structure(structure, name)))
)
SELECT m.*, ST_ClusterDBSCAN(m.geometry, eps := oim_piece_gap() * stretch.widest, minpoints := 1)
                OVER (PARTITION BY m.partition) AS cluster
  FROM member m CROSS JOIN (SELECT oim_max_stretch() AS widest) stretch
 WHERE m.kind = 'street'
UNION ALL
SELECT m.*, ST_ClusterDBSCAN(m.geometry, eps := oim_wide_gap() * stretch.widest, minpoints := 1)
                OVER (PARTITION BY m.partition) AS cluster
  FROM member m CROSS JOIN (SELECT oim_max_stretch() AS widest) stretch
 WHERE m.kind <> 'street' AND m.partition NOT LIKE '%|river'
UNION ALL
SELECT m.*, ST_ClusterDBSCAN(m.geometry, eps := oim_river_gap() * stretch.widest, minpoints := 1)
                OVER (PARTITION BY m.partition) AS cluster
  FROM member m CROSS JOIN (SELECT oim_max_stretch() AS widest) stretch
 WHERE m.partition LIKE '%|river';
ANALYZE grouped;

-- One row per result: a group's name (its longest piece's), sort (its most important
-- piece's), commune, a point on its longest piece and its extent; peaks and passes
-- their point and altitude ("2962": the mapped value's number).
CREATE TEMP TABLE place_result AS
SELECT row_number() OVER () AS id, r.* FROM (
SELECT (array_agg(name ORDER BY ST_Length(geometry) DESC))[1] AS name,
       -- A river with water between its banks is a river; water alone a lake.
       CASE WHEN bool_or(kind = 'waterway') THEN 'waterway' ELSE min(kind) END AS kind,
       (array_agg(type ORDER BY kind = 'waterway' DESC, oim_piece_rank(kind, type)))[1] AS subtype,
       (array_agg(commune ORDER BY ST_Length(geometry) DESC))[1] AS commune,
       (array_agg(commune_name ORDER BY ST_Length(geometry) DESC))[1] AS town,
       NULL::text AS detail,
       (array_agg(point ORDER BY ST_Length(geometry) DESC, ST_Area(geometry) DESC))[1] AS point,
       -- ST_Extent's box has no SRID of its own.
       ST_SetSRID(ST_Extent(geometry)::geometry, 3857) AS extent,
       ST_Collect(geometry) AS shape
  FROM grouped
 GROUP BY partition, cluster
UNION ALL
SELECT name, kind, nullif(type, ''), commune, commune_name, substring(ele FROM '^-?[0-9]+'), point, NULL, NULL
  FROM piece WHERE kind IN ('peak', 'pass') OR (kind = 'nature' AND ST_Dimension(geometry) = 0)
) r;
ANALYZE place_result;

-- The bridges and tunnels found, by name: a road of one's name near it is its
-- approach (the Pont de Normandie's), found as the bridge, not a street of its own.
CREATE TEMP TABLE named_structure AS
SELECT lower(name) AS name, extent FROM place_result WHERE kind IN ('bridge', 'tunnel');
CREATE INDEX ON named_structure (name);
ANALYZE named_structure;

DROP TABLE IF EXISTS search_place_more;
CREATE TABLE search_place_more AS
WITH kept AS (
    SELECT r.id, r.name, r.kind, r.subtype, r.commune, r.town, r.detail, r.point, r.extent
      FROM place_result r
     WHERE NOT (r.kind = 'street' AND (oim_names_structure('bridge', r.name) OR oim_names_structure('tunnel', r.name))
                AND EXISTS (SELECT 1 FROM named_structure s
                             WHERE s.name = lower(r.name)
                               AND ST_DWithin(s.extent, r.extent, oim_wide_gap() * oim_max_stretch())
                               AND ST_DWithin(s.extent, r.extent, oim_units(oim_wide_gap(), r.extent))))
), placed AS (
    -- Where it is: its commune, else (outside France) the nearest town within 10 km.
    SELECT r.*, coalesce(r.town, (SELECT p.name FROM osm_place p
                                   WHERE p.type IN ('city', 'town', 'village')
                                     AND ST_DWithin(p.geometry, r.point, 10000 * oim_max_stretch())
                                     AND ST_DWithin(p.geometry, r.point, oim_units(10000, r.point))
                                   ORDER BY p.geometry <-> r.point LIMIT 1)) AS place,
           ST_Transform(r.extent, 4326) AS box
      FROM kept r
)
-- Its extent as four numbers (degrees; float4: about a metre), not a polygon (120
-- bytes a row); none for a point.
SELECT id, name, kind, subtype, commune, place AS town, detail,
       ST_Transform(point, 4326) AS geometry,
       ST_XMin(box)::real AS west, ST_YMin(box)::real AS south, ST_XMax(box)::real AS east, ST_YMax(box)::real AS north,
       -- How large a landmark it is, the larger first among equals (search/streets.py,
       -- ranking.py): a peak's altitude (metres), a river's, canal's or lake's extent
       -- or a natural feature's extent (thousandths of a degree across); none for the rest.
       CASE WHEN kind = 'peak' THEN detail::integer
            WHEN kind IN ('water', 'nature') OR subtype IN ('river', 'canal')
                THEN ((ST_XMax(box) - ST_XMin(box) + ST_YMax(box) - ST_YMin(box)) * 1000)::integer
       END AS landmark_size,
       lower(unaccent(name)) AS name_plain, oim_name_variants(name) AS name_variants,
       lower(unaccent(name || ' ' || coalesce(place, ''))) AS name_town
  FROM placed;

CREATE INDEX search_place_more_name ON search_place_more (substr(name_plain, 1, 20) text_pattern_ops);
CREATE INDEX search_place_more_name_words ON search_place_more USING gin (name_plain gin_trgm_ops);
CREATE INDEX search_place_more_name_variants ON search_place_more USING gin (name_variants);
CREATE INDEX search_place_more_name_town ON search_place_more USING gin (name_town gin_trgm_ops);
CREATE INDEX search_place_more_geometry ON search_place_more USING gist (geometry);
ANALYZE search_place_more;

-- Their whole shapes (a point has none), in a table of their own: the search reads
-- search_place_more whole pages at a time, and these are twice its size.
DROP TABLE IF EXISTS search_place_shape;
CREATE TABLE search_place_shape AS
SELECT r.id, r.shape FROM place_result r JOIN search_place_more p USING (id) WHERE r.shape IS NOT NULL;
ALTER TABLE search_place_shape ADD PRIMARY KEY (id);
ANALYZE search_place_shape;

-- The communes by INSEE code and postcode, the neighbourhoods by code (search/communes.py).
CREATE INDEX IF NOT EXISTS extra_commune_code ON extra.commune (code);
CREATE INDEX IF NOT EXISTS extra_neighbourhood_code ON extra.neighbourhood (code);

-- Each French commune's town hall, where the search places its elected officials
-- (search/elected.py), with the commune's name: OpenStreetMap's amenity=townhall in it
-- (37,000 for 34,700 communes in France), else the commune's point on its surface.
-- When there are several, the first by oim_town_hall_rank, then the nearest the
-- commune's middle.
--
-- A commune's name as the search compares it ("maire de la rochelle", "maire du mans"):
-- lower case, no accents, words only, without its article ("rochelle", "mans").
CREATE OR REPLACE FUNCTION oim_commune_key(name text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
    SELECT regexp_replace(trim(regexp_replace(lower(unaccent(name)), '[^a-z0-9]+', ' ', 'g')),
                          '^(le|la|les|l) ', '')
$$;

-- How likely a commune's town hall is the one its council sits in, lower first: one
-- named "Hôtel de ville" (Paris's, Lyon's, Marseille's, Strasbourg's), then "Mairie"
-- or "Mairie de <the commune>", then the others; an annexe's, a merged former
-- commune's, an arrondissement's or a neighbourhood's last (townhall:type, or its
-- name). A name that only mentions the commune isn't enough ("Centre Administratif
-- Ville et Eurométropole de Strasbourg", "Mairie du 5e - Annexe Vieux-Lyon").
CREATE OR REPLACE FUNCTION oim_town_hall_rank(name text, type text, commune text) RETURNS integer
LANGUAGE sql IMMUTABLE AS $$
    WITH plain AS (SELECT oim_commune_key(coalesce(name, '')) AS hall)
    SELECT CASE
        WHEN coalesce(type, '') ~* 'annex|d[ée]l[ée]gu|arrondissement|quartier'
          OR hall ~ '\m(annexe|arrondissements?|quartier|deleguee|proximite)\M' THEN 3
        WHEN hall ~ '^hotel de ville' THEN 0
        WHEN hall = 'mairie'
          OR oim_commune_key(regexp_replace(hall, '^mairie (de |du |des |d )?', ''))
             = oim_commune_key(commune) THEN 1
        ELSE 2 END
      FROM plain
$$;

CREATE TEMP TABLE town_hall_found AS
SELECT DISTINCT ON (c.code) c.code AS commune, o.point
  FROM commune_part c
  JOIN osm_object o ON ST_Intersects(o.point, c.geometry)
 WHERE o.tags->>'amenity' = 'townhall'
 ORDER BY c.code, oim_town_hall_rank(o.name, o.tags->>'townhall:type', c.name),
          o.point <-> (SELECT ST_PointOnSurface(m.geometry) FROM extra.commune m WHERE m.code = c.code),
          o.osm_id;

DROP TABLE IF EXISTS search_town_hall;
CREATE TABLE search_town_hall AS
SELECT c.code AS commune, c.name, oim_commune_key(c.name) AS name_key,
       ST_X(ST_Transform(coalesce(f.point, ST_PointOnSurface(c.geometry)), 4326)) AS lon,
       ST_Y(ST_Transform(coalesce(f.point, ST_PointOnSurface(c.geometry)), 4326)) AS lat
  FROM extra.commune c
  LEFT JOIN town_hall_found f ON f.commune = c.code
 WHERE NOT extra.is_arrondissement(c.code);
ALTER TABLE search_town_hall ADD PRIMARY KEY (commune);
CREATE INDEX search_town_hall_name ON search_town_hall (name_key text_pattern_ops);
ANALYZE search_town_hall;
