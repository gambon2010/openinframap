-- Fork: the official lists' entries on the map (docs/plans/archive/official-sites.md): each one tied
-- to a site (official-ties.sql), or a new site of its own when that's sure, or in doubt:
-- found by the search only. The sites' table (site_feature: sites.sql) is changed here, and
-- put back as it was first: run again after an update of a list.

-- Back to the sites as sites.sql made them.
CREATE TABLE IF NOT EXISTS site_before_official (LIKE site_feature);
DELETE FROM site_feature WHERE tags ? 'by_list' OR id IN (SELECT id FROM site_before_official);
INSERT INTO site_feature SELECT * FROM site_before_official;
TRUNCATE site_before_official;

-- What a site without an OpenStreetMap number is known by, always the same (statuses and
-- notes keep it): from its official number, short enough for the map's numbers.
CREATE OR REPLACE FUNCTION oim_official_id(source text, number text) RETURNS bigint LANGUAGE sql IMMUTABLE AS $$
    SELECT ('x' || left(md5(source || '/' || number), 13))::bit(52)::bigint
$$;

-- A day unit, a consultation or a team of a hospital's, away from it: people go there, but
-- it's no hospital.
CREATE OR REPLACE FUNCTION oim_is_day_unit(name text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = public, pg_temp AS $$
    SELECT coalesce(name ~* '\mC\.?M\.?P|CATT|\mCTT?P\M|h[oô]p(ital)?\.? de jour|\mH\.?D?\.?J\M|\mHJ|\mHDJ|consult|\mHTP\M|temps partiel|accueil th[ée]rap|psychoth|m[ée]dico[- ]psy|\mde jour\M|maison des (ado|femmes)|maison th[ée]rap|appartement|[ée]quipe|smur\M|\mCAMPS\M|ambulatoire|planification', false)
$$;

-- How far (real metres) from an entry an object nobody claims could still be its place.
CREATE OR REPLACE FUNCTION oim_unclaimed_reach(kind text) RETURNS float LANGUAGE sql IMMUTABLE AS $$
    SELECT CASE WHEN kind = 'blood_donation' THEN 600.0 ELSE 300.0 END
$$;

-- The tied entries' sites (site_id): their object's own; else the twin drawn instead of it
-- (sites.sql: one thing mapped twice); none when the map doesn't draw the object yet.
DROP TABLE IF EXISTS official_sign CASCADE;
CREATE TABLE official_sign AS
SELECT t.source, t.number, e.kind, 'place' AS state, t.clue AS why, t.osm_id, coalesce(own.id, twin.id) AS site_id
  FROM official_tie t
       JOIN official_entry e USING (source, number)
       JOIN osm_object o ON o.osm_id = t.osm_id
       LEFT JOIN LATERAL (
           SELECT s.id FROM site_feature s
            WHERE s.geometry && coalesce(o.geometry, o.point) AND s.osm_id = oim_imposm_id(t.osm_id) LIMIT 1) own ON true
       LEFT JOIN LATERAL (
           SELECT s.id FROM site_feature s
            WHERE own.id IS NULL AND s.category IN ('health', 'shelter', 'fuel') AND lower(s.name) = lower(o.name)
              AND ST_DWithin(s.geometry, coalesce(o.geometry, o.point), oim_units(30, o.point)) LIMIT 1) twin ON true;

CREATE INDEX official_sign_object ON official_sign (osm_id);
ANALYZE official_sign;

-- The others: new when nothing of their kind could be them, else why it's in doubt.
INSERT INTO official_sign
SELECT e.source, e.number, e.kind, CASE WHEN doubt IS NULL THEN 'new' WHEN doubt = 'none' THEN 'none' ELSE 'doubt' END, doubt, NULL, NULL
  FROM official_entry e
       LEFT JOIN official_checked c USING (source, number)
       CROSS JOIN LATERAL (
           SELECT CASE
               WHEN c.verdict = 'none' THEN 'none'
               WHEN c.verdict IN ('new', 'clinic') THEN NULL
               WHEN NOT e.exact THEN 'position'
               WHEN e.company_closed THEN 'closed'
               WHEN EXISTS (SELECT 1 FROM official_object o
                             WHERE e.kind = ANY (o.kinds)
                               AND ST_DWithin(o.outline, e.geometry, oim_units(oim_tie_reach('kind'), e.geometry))) THEN 'beside'
               -- One nobody claims, whose name doesn't say it's another (blood donation has one body
               -- for all: its names say nothing).
               WHEN EXISTS (SELECT 1 FROM official_object o
                             WHERE e.kind = ANY (o.kinds)
                               AND ST_DWithin(o.geometry, e.geometry, oim_units(oim_unclaimed_reach(e.kind), e.geometry))
                               AND (e.kind = 'blood_donation' OR o.words = '{}' OR e.words = '{}' OR o.words && e.words)
                               AND NOT EXISTS (SELECT 1 FROM official_tie t WHERE t.osm_id = o.osm_id)) THEN 'maybe'
               -- Too large to be missing without a look, but for its units in town.
               WHEN e.kind = 'hospital' AND NOT oim_is_day_unit(p.name) THEN 'hospital' END AS doubt
             FROM extra.official_place p WHERE p.source = e.source AND p.number = e.number) reason
 WHERE NOT EXISTS (SELECT 1 FROM official_tie t WHERE t.source = e.source AND t.number = e.number);

-- What a site is by its entries: a shelter by all their types; else the first of these.
CREATE OR REPLACE FUNCTION oim_site_kind_by_entries(kinds text[], types text[], day_unit boolean) RETURNS text LANGUAGE sql STABLE AS $$
    SELECT CASE
        WHEN 'hospital' = ANY (kinds) THEN CASE WHEN day_unit THEN 'clinic' ELSE 'hospital' END
        WHEN types <> '{}' THEN oim_shelter_kind(types)
        ELSE (SELECT kind FROM unnest(ARRAY['pharmacy', 'nursing_home', 'health_centre', 'laboratory', 'dialysis',
                                            'blood_donation', 'fuel']) WITH ORDINALITY o(kind, rank)
               WHERE kind = ANY (kinds) ORDER BY rank LIMIT 1) END
$$;

-- The new ones, those of one place together: a body's entries of one kind on one spot; two
-- pharmacies or fuel stations there are one with a new owner.
CREATE TEMP TABLE new_site AS
WITH spot AS (
    SELECT g.source, g.number, g.kind, p.name, p.details, e.geometry,
           oim_is_day_unit(p.name) OR c.verdict IS NOT DISTINCT FROM 'clinic' AS day_unit,
           CASE WHEN g.kind IN ('pharmacy', 'fuel') THEN 0 ELSE coalesce(e.siren, -row_number() OVER ()) END AS body
      FROM official_sign g JOIN official_entry e USING (source, number) JOIN extra.official_place p USING (source, number)
           LEFT JOIN official_checked c USING (source, number)
     WHERE g.state = 'new'
), placed AS (
    SELECT *, ST_ClusterDBSCAN(geometry, oim_tie_reach('kind') * oim_max_stretch(), 1) OVER (PARTITION BY source, kind, body) AS place
      FROM spot
)
SELECT source, min(number) AS number, array_agg(number) AS numbers, array_agg(DISTINCT kind) AS kinds,
       (array_agg(name ORDER BY number))[1] AS name, (array_agg(details->>'operator' ORDER BY number))[1] AS operator,
       ARRAY(SELECT DISTINCT type FROM unnest(array_agg(details)) d, jsonb_array_elements_text(d->'types') type) AS types,
       bool_and(day_unit) AS day_unit, (array_agg(geometry ORDER BY number))[1] AS geometry
  FROM placed GROUP BY source, kind, body, place;

-- The objects tied but not drawn yet.
CREATE TEMP TABLE undrawn_site AS
SELECT g.osm_id, array_agg(DISTINCT g.kind) AS kinds, bool_and(oim_is_day_unit(p.name)) AS day_unit,
       ARRAY(SELECT DISTINCT type FROM unnest(array_agg(p.details)) d, jsonb_array_elements_text(d->'types') type) AS types
  FROM official_sign g JOIN extra.official_place p USING (source, number)
 WHERE g.state = 'place' AND g.site_id IS NULL
 GROUP BY g.osm_id;

-- After every id in use: the sites' and the made bases' (site-parts.sql).
CREATE TEMP SEQUENCE added_id;
SELECT setval('added_id', greatest((SELECT max(id) FROM site_feature), (SELECT max(id) FROM site_made_base), 1));

INSERT INTO site_feature (id, osm_id, geometry, name, kind, category, importance, tags, area)
SELECT nextval('added_id'), osm_id, geometry, name, kind, site_category(kind), site_importance(kind, tags, area), tags, area
  FROM (
    SELECT oim_imposm_id(o.osm_id) AS osm_id, coalesce(o.geometry, o.point) AS geometry, o.name,
           oim_site_kind_by_entries(u.kinds, u.types, u.day_unit) AS kind,
           hstore(ARRAY(SELECT key FROM jsonb_each_text(o.tags)), ARRAY(SELECT value FROM jsonb_each_text(o.tags)))
               || hstore('by_list', 'object') AS tags,
           CASE WHEN ST_Dimension(o.geometry) = 2 THEN oim_ground_area(o.geometry) ELSE 0 END AS area
      FROM undrawn_site u JOIN osm_object o USING (osm_id)
    UNION ALL
    SELECT NULL, geometry, name, oim_site_kind_by_entries(kinds, types, day_unit),
           hstore(ARRAY['by_list', 'own_id', 'name', 'operator'],
                  ARRAY['new', oim_official_id(source, number)::text, name, operator]), 0
      FROM new_site) added;
UPDATE official_sign g SET site_id = s.id
  FROM site_feature s
 WHERE g.site_id IS NULL AND g.state = 'place' AND s.tags->'by_list' = 'object' AND s.osm_id = oim_imposm_id(g.osm_id);
UPDATE official_sign g SET site_id = s.id
  FROM (SELECT source, unnest(numbers) AS number, oim_official_id(source, number)::text AS own_id FROM new_site) n
       JOIN site_feature s ON s.tags->'own_id' = n.own_id
 WHERE g.source = n.source AND g.number = n.number;
CREATE UNIQUE INDEX official_sign_entry ON official_sign (source, number);
CREATE INDEX official_sign_site ON official_sign (site_id);
ANALYZE official_sign;

-- Drawn sites whose entries say better what they are: a clinic that is a health centre, a
-- shelter of other types.
CREATE TEMP TABLE better AS
SELECT s.id, oim_site_kind_by_entries(array_agg(g.kind), ARRAY(
           SELECT DISTINCT type FROM unnest(array_agg(p.details)) d, jsonb_array_elements_text(d->'types') type), false) AS kind
  FROM official_sign g JOIN extra.official_place p USING (source, number) JOIN site_feature s ON s.id = g.site_id
 WHERE NOT s.tags ? 'by_list' AND (s.kind = 'clinic' OR s.category = 'shelter')
 GROUP BY s.id;
DELETE FROM better USING site_feature s WHERE s.id = better.id AND (better.kind = s.kind OR better.kind = 'hospital');

-- One place drawn twice: a site with the number of an entry tied to another of its kind there.
CREATE TEMP TABLE second_sign AS
SELECT DISTINCT twice.id
  FROM official_sign g
       JOIN official_object o ON o.numbers @> ARRAY[g.number] AND o.osm_id <> g.osm_id
       JOIN site_feature kept ON kept.id = g.site_id
       JOIN site_feature twice ON twice.osm_id = oim_imposm_id(o.osm_id) AND twice.geometry && o.geometry AND twice.id <> kept.id
 WHERE g.state = 'place' AND twice.kind = kept.kind
   AND ST_DWithin(twice.geometry, kept.geometry, oim_units(oim_tie_reach('same_body'), kept.geometry))
   AND NOT EXISTS (SELECT 1 FROM official_sign own WHERE own.site_id = twice.id);

INSERT INTO site_before_official
SELECT * FROM site_feature WHERE id IN (SELECT id FROM better UNION SELECT id FROM second_sign);
DELETE FROM site_feature WHERE id IN (SELECT id FROM second_sign);
UPDATE site_feature s
   SET kind = b.kind, category = site_category(b.kind), importance = site_importance(b.kind, s.tags, s.area)
  FROM better b WHERE b.id = s.id;
ANALYZE site_feature;
ANALYZE official_sign;
