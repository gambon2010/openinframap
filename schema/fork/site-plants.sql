-- Fork: the tanks and silos standing inside a plant the infrastructure layers draw (an
-- oil or gas site, a power plant, a waterworks): the plant stands for them, and its
-- card counts them (web-backend place_facts.py), as a military base's its parts. After
-- site-kinds.sql (what a tank holds), before sites.sql (which leaves them out).

-- The plants, by upstream's layer that draws them. The pipelines' substations are
-- petroleum sites too.
DROP TABLE IF EXISTS site_plant CASCADE;
CREATE TABLE site_plant AS
SELECT 'petroleum_site' AS layer, osm_id, geometry FROM osm_petroleum_site
UNION ALL SELECT 'power_plant', osm_id, geometry FROM power_plant
UNION ALL SELECT 'wastewater_plant', osm_id, geometry FROM osm_wastewater_plant
UNION ALL SELECT 'water_treatment_plant', osm_id, geometry FROM osm_water_treatment_plant;
CREATE INDEX site_plant_geometry ON site_plant USING gist (geometry);
CREATE INDEX site_plant_osm_id ON site_plant (osm_id);
ANALYZE site_plant;

-- Each tank or silo in one, or mapped as one (a tank tagged as an oil site): the smallest
-- around it.
DROP TABLE IF EXISTS site_plant_piece CASCADE;
CREATE TABLE site_plant_piece AS
WITH vessel AS MATERIALIZED (
    SELECT id AS site_id, osm_id, type AS what, oim_tank_content(tags->'content') AS content,
           ST_PointOnSurface(geometry) AS inside
      FROM osm_site WHERE type IN ('storage_tank', 'silo')
), found AS (
    SELECT v.*, p.layer, p.osm_id AS plant_id, 0 AS area
      FROM vessel v JOIN site_plant p ON p.osm_id = v.osm_id
    UNION ALL
    SELECT v.*, p.layer, p.osm_id, ST_Area(p.geometry)
      FROM vessel v JOIN site_plant p ON ST_Intersects(p.geometry, v.inside)
     WHERE p.osm_id <> v.osm_id
)
SELECT DISTINCT ON (site_id) site_id, layer, plant_id, plant_id = osm_id AS is_the_plant, what, content
  FROM found ORDER BY site_id, area;
CREATE UNIQUE INDEX site_plant_piece_site ON site_plant_piece (site_id);
CREATE INDEX site_plant_piece_plant ON site_plant_piece (layer, plant_id);
ANALYZE site_plant_piece;
