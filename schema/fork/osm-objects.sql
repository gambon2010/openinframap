-- Fork: the fork's own OpenStreetMap objects, each once (scripts/osm_objects.py fills
-- it after the import, from the region's extract): named buildings, interiors' pieces,
-- points of interest, places, critical sites. `is` says what the fork uses each as
-- (an object can be several: a town hall is a building, a site and a point of
-- interest); the rest of the fork reads them through views of it, filtered by that.
-- Upstream's infrastructure tables (imposm) are apart.
CREATE TABLE IF NOT EXISTS osm_object (
    osm_id text PRIMARY KEY,         -- its kind and id: 'n123', 'w4487769', 'r6'
    name text,
    "is" text[] NOT NULL,            -- building, indoor, poi, place, site
    site_key text,                   -- a site's key that makes it one (osm_object_kinds.py: amenity...)
    tags jsonb NOT NULL,
    point geometry(Point, 3857) NOT NULL,           -- a point inside it
    geometry geometry(Geometry, 3857)               -- its shape; NULL for a point of interest alone
);
CREATE INDEX IF NOT EXISTS osm_object_is ON osm_object USING gin ("is");
CREATE INDEX IF NOT EXISTS osm_object_point ON osm_object USING gist (point);
CREATE INDEX IF NOT EXISTS osm_object_geometry ON osm_object USING gist (geometry);
-- Found by Wikidata id (web-backend search/ids.py: "Q12345").
CREATE INDEX IF NOT EXISTS osm_object_wikidata ON osm_object ((tags ->> 'wikidata')) WHERE tags ? 'wikidata';

-- The search's named pieces (scripts/osm_named_ways.py fills it with osm_object): streets,
-- railways on a bridge or in a tunnel, waterways, lakes, bridges' outlines, peaks and
-- passes, a piece each (a street is many: search-places.sql groups them).
-- Not indexed: only read whole, by search-places.sql.
CREATE TABLE IF NOT EXISTS osm_named_way (
    osm_id text NOT NULL,            -- 'n123', 'w4487769', 'r6'
    name text NOT NULL,
    kind text NOT NULL,              -- street, railway, waterway, water, bridge, peak, pass
    type text,                       -- residential, river, reservoir, volcano...
    structure text,                  -- bridge or tunnel: a line on or in one
    structure_name text,             -- that bridge's or tunnel's own name (bridge:name)
    ele text,                        -- a peak's or pass's altitude, as mapped
    geometry geometry(Geometry, 3857) NOT NULL    -- simplified (osm_named_ways.py)
);

-- What the search finds by a number on a road or a railway (scripts/osm_markers.py
-- fills it with osm_object): road distance markers, railway kilometre points, level
-- crossings, motorway exits; their road or line when they say it.
CREATE TABLE IF NOT EXISTS osm_numbered_point (
    osm_id text NOT NULL,            -- 'n123'
    kind text NOT NULL,              -- road_marker, rail_marker, level_crossing, motorway_exit
    road text,                       -- "D 422" (a distance marker's, when it says it)
    number text,                     -- its PR, PK, PN or exit's number, as mapped ("12", "412.3")
    name text,                       -- an exit's ("Porte de Goulaine")
    geometry geometry(Point, 3857) NOT NULL
);
-- The numbered main roads and the railways, for those points that don't say which
-- they're on (search-markers.sql finds the nearest), and to select one whole.
CREATE TABLE IF NOT EXISTS osm_ref_way (
    osm_id text NOT NULL,            -- 'w4487769'
    kind text NOT NULL,              -- road, railway
    ref text,                        -- a road's number ("A 35"), a line's SNCF code ("070000")
    name text,                       -- a line's ("Ligne de Paris-Est à Strasbourg-Ville")
    geometry geometry(Geometry, 3857) NOT NULL    -- simplified (osm_markers.py)
);
CREATE INDEX IF NOT EXISTS osm_ref_way_geometry ON osm_ref_way USING gist (geometry);
-- The large buildings that may be a depot (scripts/osm_large_buildings.py): depots.sql
-- shows a wholesaler as one when it's in such a building.
CREATE TABLE IF NOT EXISTS osm_large_building (
    osm_id text PRIMARY KEY,         -- 'w4487769', 'r6'
    area integer NOT NULL,           -- m²
    geometry geometry(Geometry, 3857) NOT NULL
);
CREATE INDEX IF NOT EXISTS osm_large_building_geometry ON osm_large_building USING gist (geometry);
-- The altitude of the peaks and passes mapped without one: the terrain's there
-- (web-backend terrain/peak_heights.py; landmarks.sql).
CREATE TABLE IF NOT EXISTS osm_peak_height (
    osm_id text PRIMARY KEY,         -- osm_named_way's
    metres real NOT NULL
);

-- A way's or relation's id on the background map (Protomaps' FeatureId): way 4487769
-- is 2·2^44 + 4487769, a relation 3·2^44 + its id.
CREATE OR REPLACE FUNCTION oim_background_id(osm_id text) RETURNS bigint
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
    SELECT CASE left(osm_id, 1) WHEN 'w' THEN 2 WHEN 'r' THEN 3 END * 17592186044416
           + substr(osm_id, 2)::bigint
$$;

-- Its id as imposm keys its tables (osm_site, upstream's): a node's or way's own id,
-- a relation's negative.
CREATE OR REPLACE FUNCTION oim_imposm_id(osm_id text) RETURNS bigint
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
    SELECT CASE left(osm_id, 1) WHEN 'r' THEN -1 ELSE 1 END * substr(osm_id, 2)::bigint
$$;

-- A number for each object, unique across nodes, ways and relations (their ids
-- overlap): the views' id, as imposm's tables had.
CREATE OR REPLACE FUNCTION oim_object_number(osm_id text) RETURNS bigint
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
    SELECT substr(osm_id, 2)::bigint * 4 + CASE left(osm_id, 1) WHEN 'n' THEN 0 WHEN 'w' THEN 1 ELSE 2 END
$$;

-- The critical sites (scripts/osm_object_kinds.py), as sites.sql and site-kinds.sql
-- read them: imposm's columns, its ids (the site overrides are keyed by them), the
-- key that made each a site and its value, the tags as hstore.
CREATE OR REPLACE VIEW osm_site AS
SELECT oim_object_number(osm_id) AS id, oim_imposm_id(osm_id) AS osm_id, site_key AS key,
       tags ->> site_key AS type, coalesce(name, '') AS name,
       hstore(ARRAY(SELECT key FROM jsonb_each_text(tags)), ARRAY(SELECT value FROM jsonb_each_text(tags))) AS tags,
       geometry
  FROM osm_object
 WHERE 'site' = ANY("is");

-- The names OpenStreetMap gives buildings ("Cathédrale Notre-Dame"), keyed like the
-- background map's buildings: their details, My layers' copies, the search.
CREATE OR REPLACE VIEW osm_building_name AS
SELECT oim_background_id(osm_id) AS building_id, name, point AS geometry
  FROM osm_object
 WHERE 'building' = ANY("is") AND left(osm_id, 1) IN ('w', 'r');
