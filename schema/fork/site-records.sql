-- Fork: which place of the map each entry of an official register is about (docs/STYLE.md,
-- "One thing, one place"): an entry isn't a place of its own. The register of classified
-- installations (ICPE) for now. A tied entry's dot is left to its place while the layer
-- drawing that is on (tegola/layers.fork.yml: home), and the place's card tells the entry
-- (web-backend place_facts.py). After the depots and the sites; before the search.

-- How far (real metres) an entry's position may be from the place's outline.
CREATE OR REPLACE FUNCTION oim_record_reach() RETURNS float LANGUAGE sql IMMUTABLE AS $$ SELECT 50.0 $$;

-- What an installation's own trade (its NAF division; most say it) and its declared
-- activities have to say for it to be such a place: a company at an airport isn't the
-- airport, a workshop beside a hospital isn't the hospital. NULL: anything. inside_only: a
-- neighbour is most often another company (a scrapyard beside a landfill, a sorting centre
-- beside a wastewater plant). Tried on France, 2026-12-31: docs/plans/archive/official-sites.md.
CREATE OR REPLACE VIEW icpe_place_rule (place_kind, trade, activity, inside_only) AS VALUES
    ('landfill', '^(08|38|42|43|84)', 'd[ée]chets (non )?(dangereux|inertes)', true),
    ('silo', NULL, '\msilos?\M', false),
    ('fuel', NULL, 'stations?[- ]service', false),
    ('slaughterhouse', NULL, 'abattoir|abattage', false),
    ('hospital', '^86', NULL, false),
    ('clinic', '^86', NULL, false),
    ('supermarket', '^47', NULL, false),
    ('wholesale', '^46', NULL, false),
    ('petroleum_site', '^(06|19|35|46|49|52)', 'inflammable|p[ée]trol|\mgaz\M', true),
    ('power_plant', '^(35|38)', 'combustion|[ée]olien|m[ée]thanisation|thermique|incin[ée]ration', true),
    ('wastewater_plant', '^(36|37|84)', '[ée]puration|boues|m[ée]than|thermique|combustion|gaz', true),
    ('water_treatment_plant', '^36', NULL, true);

-- The places an entry can be about, by Data layers entry (its layers' prefix: home).
CREATE TEMP TABLE record_place AS
SELECT CASE category WHEN 'oil_gas' THEN 'petroleum_' WHEN 'water' THEN 'water_' ELSE 'sites_' || category END AS home,
       osm_id, kind, geometry,
       -- The sites' first zoom: each is there from it, alone or in a group.
       4 AS home_zoom
  FROM site_feature WHERE kind IN (SELECT place_kind FROM icpe_place_rule)
UNION ALL
SELECT CASE layer WHEN 'petroleum_site' THEN 'petroleum_' WHEN 'power_plant' THEN 'power_' ELSE 'water_' END,
       osm_id, layer, geometry,
       -- From where upstream's style draws them, small ones included.
       CASE layer WHEN 'petroleum_site' THEN 5 ELSE 11 END
  FROM site_plant;
CREATE INDEX ON record_place USING gist (geometry);
ANALYZE record_place;

DROP TABLE IF EXISTS site_record CASCADE;
CREATE TABLE site_record (
    source text NOT NULL,            -- the register's (extra.source)
    record text NOT NULL,            -- the entry's official number
    home text NOT NULL,              -- the Data layers entry that draws its place
    home_zoom integer NOT NULL,      -- and from which zoom
    place_kind text NOT NULL,        -- the site's kind, the plant's layer, or depot
    place_id bigint NOT NULL,        -- its osm_id, or the depot's id
    clue text NOT NULL,              -- number, inside, near
    PRIMARY KEY (source, record)
);

-- The surest first: the depots are the register's own entries.
INSERT INTO site_record
SELECT f.source, f.details->>'aiot', 'depots', d.from_zoom, 'depot', d.id, 'number'
  FROM extra.facility f JOIN depot d ON d.id = nullif(ltrim(f.details->>'aiot', '0'), '')::bigint
 WHERE f.kind = 'icpe'
ON CONFLICT DO NOTHING;

INSERT INTO site_record
SELECT DISTINCT ON (f.source, f.details->>'aiot')
       f.source, f.details->>'aiot', p.home, p.home_zoom, p.kind, p.osm_id, CASE WHEN around.inside THEN 'inside' ELSE 'near' END
  FROM extra.facility f
       CROSS JOIN (SELECT oim_max_stretch() AS widest) stretch
       JOIN record_place p ON p.geometry && ST_Expand(f.geometry, oim_record_reach() * stretch.widest)
                          AND ST_DWithin(p.geometry, f.geometry, oim_units(oim_record_reach(), f.geometry))
       JOIN icpe_place_rule r ON r.place_kind = p.kind
                             AND (r.trade IS NULL OR coalesce(f.details->>'naf', '') ~ r.trade)
                             AND (r.activity IS NULL OR f.details->>'activities' ~* r.activity)
       CROSS JOIN LATERAL (SELECT ST_Intersects(p.geometry, f.geometry) AS inside) around
 WHERE f.kind = 'icpe'
   -- Beside two of a kind, which one isn't known.
   AND (around.inside OR NOT r.inside_only AND NOT EXISTS (
       SELECT 1 FROM record_place other
        WHERE other.kind = p.kind AND other.osm_id <> p.osm_id
          AND ST_DWithin(other.geometry, f.geometry, oim_units(oim_record_reach(), f.geometry))))
 ORDER BY f.source, f.details->>'aiot', around.inside DESC, ST_Distance(p.geometry, f.geometry)
ON CONFLICT DO NOTHING;
CREATE INDEX site_record_place ON site_record (place_id, place_kind);
ANALYZE site_record;
