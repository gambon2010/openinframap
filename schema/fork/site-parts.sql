-- Fork: the parts of military sites (site_feature: sites.sql). A military site inside
-- a larger one is a part of the smallest around it, its base: a depot's bunkers, a
-- camp's ranges, a fort's casemates. A base keeps its icon and label; what each part
-- shows depends on what it is (site_part.part):
--   building  a building (tagged one, or a bunker, casemate, barracks... mapped as
--             military only), named or not of another kind than its base (a
--             camp's barracks blocks): drawn as a building, no icon, from zoom 15,
--             raised in 3D; its kind in its details;
--   own_kind  a kind other than its base's (a range in a camp, a named radar
--             station on an air base): marked as itself, its icon and area;
--   zone      the rest (a fenced plot, a field of the depot): an outline, no icon,
--             from zoom 15.
-- Zoomed out, a base's building and zone parts aren't drawn nor counted in the
-- numbered groups (site-points.sql): the base stands for them, and its details count
-- them and the radio towers inside (site_part_count). Buildings of one kind standing
-- together with no military area mapped around them (a forest's ammunition
-- magazines, a strongpoint's bunkers) get a base made for them (site_made_base): its
-- parts widened and joined, named after the place their names share (the
-- Biesenberg's works); unnamed plots sharing a Wikipedia article (the Émetteur
-- d'Issoudun's 13) one too, named after it. Safe to run more than once; run after
-- sites.sql.

-- The words of works' names are compared without accents (search.sql, later in a
-- build, installs it too).
CREATE EXTENSION IF NOT EXISTS unaccent;

-- How close (real metres) buildings of one kind stand, and how many, to make a base
-- for them when none is mapped; a storage area tagged military=ammunition is a
-- magazine (a building) under this size, else a depot's ground (m²).
-- Made-base clustering: PostGIS's DBSCAN, on coordinates scaled to real metres.
CREATE OR REPLACE FUNCTION oim_made_base_gap() RETURNS float LANGUAGE sql IMMUTABLE AS $$ SELECT 150.0 $$;
CREATE OR REPLACE FUNCTION oim_made_base_min_parts() RETURNS integer LANGUAGE sql IMMUTABLE AS $$ SELECT 5 $$;
CREATE OR REPLACE FUNCTION oim_magazine_max_area() RETURNS float LANGUAGE sql IMMUTABLE AS $$ SELECT 5000.0 $$;

-- How wide (real metres) a made base is drawn around each of its parts: the base is
-- its parts widened and joined, not their hull (far-apart bunkers made long slivers
-- across valleys and roads: the Biesenberg, 2026-11-21).
CREATE OR REPLACE FUNCTION oim_made_base_margin() RETURNS float LANGUAGE sql IMMUTABLE AS $$ SELECT 50.0 $$;
-- Parts this close (real metres, twice this) are joined into one shape (the joined
-- shape widened by it, then narrowed back: a morphological closing): a base reads as
-- one place, its far parts apart rather than bridged across a valley.
CREATE OR REPLACE FUNCTION oim_made_base_closing() RETURNS float LANGUAGE sql IMMUTABLE AS $$ SELECT 100.0 $$;
-- The furthest (real metres) a made base spreads: a longer group of buildings (a line
-- of bunkers along a ridge) is split into bases about this wide; not the owner's
-- whole places (site_made_base_whole).
CREATE OR REPLACE FUNCTION oim_made_base_spread() RETURNS float LANGUAGE sql IMMUTABLE AS $$ SELECT 2000.0 $$;
-- How far apart (real metres) works sharing a name's stem can be and be one base
-- ("Ligne Maginot Kasematte Biesenberg 5" and "Ligne Maginot Casernement du
-- Biesenberg": the Biesenberg's).
CREATE OR REPLACE FUNCTION oim_work_name_reach() RETURNS float LANGUAGE sql IMMUTABLE AS $$ SELECT 2000.0 $$;
-- A stem found in more places than this (groups out of reach of each other) says what
-- the works are, not where ("Tobrouk", a kind of bunker; "Ricovero", Italian for a
-- shelter; "Minenwerfer"), whatever the language: no base named after it.
CREATE OR REPLACE FUNCTION oim_work_name_places() RETURNS integer LANGUAGE sql IMMUTABLE AS $$ SELECT 2 $$;

-- What a fortification work's name says of where it is, as written, the words that
-- say what it is left out: "Ligne Maginot Kasematte Biesenberg 5" and "Ligne Maginot
-- Casernement du Biesenberg" are both at "Biesenberg"; NULL when nothing's left ("Bloc
-- 3"). The words in French, German and Italian, the fortified lines' languages; compared in
-- lower case without accents.
CREATE OR REPLACE FUNCTION oim_work_place(name text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = public, pg_temp AS $$
    SELECT nullif(array_to_string(array_agg(word ORDER BY n), ' '), '')
      FROM regexp_split_to_table(
               regexp_replace(coalesce(name, ''), 'ligne[- ]*magi?n?ot|n°|[^[:alnum:]]+', ' ', 'gi'),
               ' ') WITH ORDINALITY AS t(word, n)
     -- A place's name is written with a capital ("Biesenberg"; "soute", "pour" aren't).
     WHERE word ~ '^[[:upper:]]' AND word !~ '[0-9]' AND length(word) > 2
       AND lower(unaccent(word)) NOT IN (
           -- what a work is
           'casemate', 'casematte', 'kasematte', 'observatoire', 'observatorium', 'abri', 'unterstand',
           'bloc', 'block', 'blockhaus', 'bunker', 'ouvrage', 'werk', 'casernement', 'caserne', 'kaserne',
           'fort', 'batterie', 'artillerie', 'infanterie', 'magasin', 'depot', 'munitionsbunker',
           'feldstellung', 'hochbeobachter', 'poste', 'entree', 'hommes', 'munitions', 'cuirassee',
           'tourelle', 'cloche', 'sommitale', 'central', 'centrale', 'maginot', 'avant', 'tobrouk', 'tobruk',
           'ssbs', 'ancienne', 'ancien', 'anciens', 'wwi', 'wwii', 'wki', 'wkii', 'minenwerfer',
           'widerstandsnest', 'combat', 'encuvement', 'traverse', 'abris', 'ricovero', 'opera', 'deutscher',
           'deutsche', 'compresseur', 'pamart', 'point', 'appui', 'bunkerruine', 'ruine', 'allemand',
           'allemande', 'allemands', 'schartenstand', 'position', 'vallo', 'alpino', 'regelbau', 'stellung',
           'kampfstand', 'beobachtungsstand', 'ringstand', 'emplacement', 'canon', 'mitrailleuse', 'guet',
           'tranchee', 'flak', 'pak', 'galerie', 'batiment', 'stockage', 'beobachter', 'caverne', 'soute',
           'inspecteur', 'ehm', 'cezf', 'alveole', 'barrage', 'briques', 'caponniere', 'simple', 'commandement',
           'coffre', 'cuve', 'dca', 'defense', 'contre', 'aeronefs', 'doppelgruppenunterstand', 'german',
           'artillery', 'hopital', 'kwk', 'ljr', 'lavoir', 'leitstand', 'mess', 'munitionsunterstand', 'passage',
           'couvert', 'plate', 'schutzbunker', 'stand', 'telefon', 'tour', 'centro', 'sappe', 'vestige',
           -- where in it, linking words
           'nord', 'sud', 'est', 'ouest', 'ost', 'west', 'centre', 'zentrum', 'petit', 'grand',
           'haut', 'bas', 'des', 'les', 'aux', 'der', 'die', 'das', 'und')
$$;

-- Plots of one site mapped apart, unnamed but sharing a Wikipedia article, within this
-- many real metres (the Émetteur d'Issoudun: 13 fenced plots, one article): one site,
-- named after the article, the plots its parts.
CREATE OR REPLACE FUNCTION oim_article_reach() RETURNS float LANGUAGE sql IMMUTABLE AS $$ SELECT 2000.0 $$;

-- Military values that are buildings, even without a building tag (Maginot line
-- works, a camp's barracks, a guard post, an ammunition magazine).
CREATE OR REPLACE FUNCTION is_military_building(tags hstore, area float) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = public, pg_temp AS $$
    SELECT tags ? 'building'
        OR coalesce(tags->'military', '') IN ('bunker', 'casemate', 'cupola', 'embrasure', 'barracks',
                                              'office', 'checkpoint', 'hangar')
        OR (tags->'military' = 'ammunition' AND area < oim_magazine_max_area())
$$;

-- What a part is, as its base's details count it: its military value (bunker,
-- barracks), else its building value (hangar), else its kind.
CREATE OR REPLACE FUNCTION part_what(tags hstore, kind text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = public, pg_temp AS $$
    SELECT coalesce(nullif(nullif(tags->'military', 'yes'), ''), nullif(nullif(tags->'building', 'yes'), ''), kind)
$$;

-- Places where the buildings of one kind standing alone are one base however far
-- apart (the 5-in-150-m rule split them): the place, how far around it, why.
CREATE OR REPLACE VIEW site_made_base_whole (lon, lat, metres, since, why) AS VALUES
    (2.94, 49.468, 3500.0, '2026-11-21'::date,
     'Forêt de Laigue (Montmacq, Saint-Léger-aux-Bois): one ammunition depot, its magazines along the forest''s roads (the owner''s call).');

-- Dropped in the order they depend on each other (each reads the next).
DROP VIEW IF EXISTS site_tile;
DROP MATERIALIZED VIEW IF EXISTS site_part_count;
DROP MATERIALIZED VIEW IF EXISTS site_part;
DROP MATERIALIZED VIEW IF EXISTS site_military;
DROP MATERIALIZED VIEW IF EXISTS site_made_base;

-- Bases made for buildings of one kind standing together, no military site around
-- them, and for unnamed plots sharing a Wikipedia article: each group's parts widened
-- and joined (oim_made_base_margin, oim_made_base_closing), with ids after
-- site_feature's; named after the place the works' names share (the Biesenberg) or
-- the article (its link kept), else unnamed (titled by its kind). Its kind is its
-- parts' (site_basis: why.ts says it). Its id changes at each build: first_part, its
-- parts' lowest OpenStreetMap number, is what a status or a note knows it by.
CREATE MATERIALIZED VIEW site_made_base AS
WITH military AS (
    SELECT id, osm_id, geometry, kind, tags, area, name FROM site_feature WHERE category IN ('military', 'military_disused')
), alone AS (
    -- Buildings with no military site around them (disused ones too: an Atlantic
    -- Wall or Maginot strongpoint's bunkers, their base grey as they are).
    SELECT p.id, p.osm_id, p.geometry, p.kind, oim_work_place(p.name) AS place,
           lower(unaccent(oim_work_place(p.name))) AS stem
      FROM military p
     WHERE is_military_building(p.tags, p.area)
       AND NOT EXISTS (
           SELECT 1 FROM military b
            WHERE b.id <> p.id AND b.area > p.area
              AND b.geometry && p.geometry AND ST_Contains(b.geometry, ST_PointOnSurface(p.geometry)))
), grouped AS (
    -- Standing together (DBSCAN, on coordinates scaled to real metres), and sharing a
    -- name's stem within reach.
    SELECT alone.*,
           ST_ClusterDBSCAN(ST_Scale(geometry, 1 / oim_stretch_at(geometry), 1 / oim_stretch_at(geometry)),
                            eps := oim_made_base_gap(), minpoints := oim_made_base_min_parts())
               OVER (PARTITION BY kind) AS cluster,
           ST_ClusterDBSCAN(ST_Scale(geometry, 1 / oim_stretch_at(geometry), 1 / oim_stretch_at(geometry)),
                            eps := oim_work_name_reach(), minpoints := 2)
               OVER (PARTITION BY kind, stem) AS stem_cluster
      FROM alone
), place_stem AS (
    -- The stems that name places: found in few of them (oim_work_name_places).
    SELECT kind, stem FROM grouped WHERE stem_cluster IS NOT NULL
     GROUP BY kind, stem HAVING count(DISTINCT stem_cluster) <= oim_work_name_places()
), placed_works AS (
    SELECT g.*, CASE WHEN p.stem IS NOT NULL THEN g.stem || '|' || g.stem_cluster END AS own_group
      FROM grouped g LEFT JOIN place_stem p ON p.kind = g.kind AND p.stem = g.stem AND g.stem_cluster IS NOT NULL
), named AS (
    -- A group standing together that holds works of a place's stem takes that stem's
    -- group (the lowest, if it holds two): its unnamed bunkers come with the named
    -- works; each stem group is then one base.
    SELECT g.*,
           coalesce(g.own_group,
                    (SELECT min(o.own_group) FROM placed_works o
                      WHERE o.kind = g.kind AND o.cluster = g.cluster AND o.own_group IS NOT NULL)) AS stem_group
      FROM placed_works g
), placed AS (
    -- Each one's group: the place it's in, where the owner made one base of a place
    -- (site_made_base_whole: numbered below 0), else its stem group, else its cluster.
    SELECT named.id, named.osm_id, named.geometry, named.kind, named.place, named.stem_group, whole.n IS NOT NULL AS whole_place,
           CASE WHEN whole.n IS NOT NULL THEN 'whole|' || whole.n
                WHEN named.stem_group IS NOT NULL THEN 'stem|' || named.stem_group
                WHEN named.cluster IS NOT NULL THEN 'cluster|' || named.cluster END AS base_key
      FROM named
           LEFT JOIN LATERAL (
               SELECT w.n FROM (SELECT row_number() OVER () AS n, * FROM site_made_base_whole) w
                CROSS JOIN LATERAL (SELECT ST_Transform(ST_SetSRID(ST_MakePoint(w.lon, w.lat), 4326), 3857) AS at) p
                WHERE ST_DWithin(named.geometry, p.at, oim_units(w.metres, p.at))
                LIMIT 1) whole ON true
), spread AS (
    -- How many bases a group makes: one, or as many as its width needs
    -- (oim_made_base_spread; never a whole place).
    SELECT kind, base_key, bool_or(whole_place) AS whole_place,
           CASE WHEN bool_or(whole_place) THEN 1
                ELSE greatest(1, ceil(oim_metres(ST_Length(ST_LongestLine(ST_Collect(geometry), ST_Collect(geometry))),
                                                 ST_Collect(geometry)) / oim_made_base_spread()))::integer END AS pieces
      FROM placed WHERE base_key IS NOT NULL
     GROUP BY kind, base_key
), split AS (
    SELECT p.*, s.pieces,
           ST_ClusterKMeans(p.geometry, s.pieces) OVER (PARTITION BY p.kind, p.base_key) AS piece
      FROM placed p JOIN spread s USING (kind, base_key)
), article_plot AS (
    -- Unnamed areas, not buildings, sharing a Wikipedia article within reach, no
    -- military site around them.
    SELECT p.osm_id, p.geometry, p.kind, p.tags->'wikipedia' AS article,
           ST_ClusterDBSCAN(ST_Scale(p.geometry, 1 / oim_stretch_at(p.geometry), 1 / oim_stretch_at(p.geometry)),
                            eps := oim_article_reach(), minpoints := 2)
               OVER (PARTITION BY p.tags->'wikipedia') AS cluster
      FROM military p
     WHERE coalesce(p.name, '') = '' AND p.tags ? 'wikipedia' AND ST_Dimension(p.geometry) = 2
       AND NOT is_military_building(p.tags, p.area)
       AND NOT EXISTS (
           SELECT 1 FROM military b
            WHERE b.area > p.area AND b.geometry && p.geometry AND ST_Contains(b.geometry, ST_PointOnSurface(p.geometry)))
), widened AS (
    -- Named as its works' place is most often written (accents kept).
    SELECT kind, mode() WITHIN GROUP (ORDER BY split.place) FILTER (WHERE split.stem_group IS NOT NULL
                                                                     AND lower(unaccent(split.place)) = split_part(split.stem_group, '|', 1)) AS name,
           hstore(ARRAY['site_basis', 'inside', 'first_part', min(osm_id)::text]) AS tags,
           ST_Union(ST_Buffer(geometry, oim_units(oim_made_base_margin(), geometry))) AS geometry
      FROM split
     GROUP BY kind, base_key, piece
    UNION ALL
    -- Named after the article's title ("fr:Émetteur d'Issoudun": "Émetteur d'Issoudun"),
    -- of the kind its plots say most often, saying more than a military area.
    SELECT coalesce(mode() WITHIN GROUP (ORDER BY kind) FILTER (WHERE kind <> 'military_area'), 'military_area'),
           regexp_replace(article, '^[a-z-]+:', ''),
           hstore(ARRAY['wikipedia', article, 'site_basis', 'inside', 'first_part', min(osm_id)::text]),
           ST_Union(ST_Buffer(geometry, oim_units(oim_made_base_margin(), geometry)))
      FROM article_plot WHERE cluster IS NOT NULL
     GROUP BY article, cluster
), shapes AS (
    SELECT kind, name, tags,
           ST_Multi(ST_Buffer(ST_Buffer(geometry, oim_units(oim_made_base_closing(), geometry)),
                              -oim_units(oim_made_base_closing(), geometry))) AS geometry
      FROM widened
)
SELECT (SELECT max(id) FROM site_feature) + row_number() OVER (ORDER BY kind, ST_XMin(geometry)) AS id,
       NULL::bigint AS osm_id, geometry, name::varchar AS name, kind,
       site_category(kind) AS category, site_importance(kind, tags, oim_ground_area(geometry)) AS importance,
       -- The name in the tags too: the map's tiles read it there.
       CASE WHEN name IS NULL THEN tags ELSE tags || hstore('name', name) END AS tags,
       oim_ground_area(geometry) AS area
  FROM shapes;
CREATE INDEX site_made_base_geometry ON site_made_base USING gist (geometry);

-- Every military site, those mapped and the bases made (with an index: the parts
-- are found through it).
CREATE MATERIALIZED VIEW site_military AS
SELECT id, osm_id, geometry, name, kind, category, importance, tags, area
  FROM site_feature WHERE category IN ('military', 'military_disused')
UNION ALL
SELECT id, osm_id, geometry, name, kind, category, importance, tags, area FROM site_made_base;
CREATE INDEX site_military_geometry ON site_military USING gist (geometry);
ANALYZE site_military;

CREATE MATERIALIZED VIEW site_part AS
WITH base AS (
    -- The smallest military site around each one (found through the geometry indexes).
    SELECT DISTINCT ON (p.id) p.id AS site_id, b.id AS base_id, b.kind AS base_kind, b.name AS base_name
      FROM site_military p
           JOIN site_military b ON b.id <> p.id AND b.area > p.area
                               AND b.geometry && p.geometry AND ST_Contains(b.geometry, ST_PointOnSurface(p.geometry))
     ORDER BY p.id, b.area
)
SELECT base.site_id, base.base_id, base.base_name,
       -- (A military area saying no more is a zone of its base, whatever the base; one
       -- with a note, site-overrides-likely.sql, has its own icon and details to say it.)
       CASE WHEN is_military_building(p.tags, p.area) AND (p.kind = base.base_kind OR coalesce(p.name, '') = '')
                THEN 'building'
            WHEN p.kind <> base.base_kind AND (p.kind <> 'military_area' OR p.tags ? 'site_note') THEN 'own_kind'
            ELSE 'zone' END AS part,
       -- What it is: its own kind when another than its base's; a building's or zone's
       -- military or building value (a bunker, a hangar); else a building of its kind,
       -- or a zone of the base ("12 × Part of the site": Issoudun's plots, a depot's
       -- fields, not twelve radio stations).
       CASE WHEN p.kind <> base.base_kind AND p.kind <> 'military_area' AND NOT is_military_building(p.tags, p.area)
                THEN p.kind
            WHEN is_military_building(p.tags, p.area) THEN part_what(p.tags, p.kind)
            ELSE part_what(p.tags, 'zone') END AS what
  FROM base JOIN site_military p ON p.id = base.site_id;
CREATE UNIQUE INDEX site_part_site ON site_part (site_id);
ANALYZE site_part;

-- Each base's parts, counted by what they are, the most first ("bunker:118,barracks:3").
-- And the radio towers in each military site (oim_is_radio_mast), by what they are and
-- whose ("tower_communication@TDF:41"): Issoudun's transmitter's (parts.ts says them).
CREATE MATERIALIZED VIEW site_part_count AS
WITH counted AS (
    SELECT base_id, what, count(*) AS n FROM site_part GROUP BY base_id, what
    UNION ALL
    SELECT s.id, 'tower_' || coalesce(m.tags->'tower:type', m.type) || coalesce('@' || (m.tags->'operator'), ''), count(*)
      FROM site_military s JOIN osm_mast m ON m.geometry && s.geometry AND ST_Intersects(s.geometry, m.geometry)
     WHERE oim_is_radio_mast(m.type, m.tags)
     GROUP BY s.id, 2
)
SELECT base_id, string_agg(what || ':' || n, ',' ORDER BY n DESC, what) AS parts
  FROM counted
 GROUP BY base_id;
CREATE UNIQUE INDEX site_part_count_base ON site_part_count (base_id);

-- The sites as the map's tiles read them (tegola/layers.fork.yml, site-points.sql),
-- the bases made included: with what each is as a part (and what it is: bunker,
-- barracks), its base's name, and a base's parts.
CREATE VIEW site_tile AS
SELECT s.*, p.part, p.what AS part_what, p.base_name, c.parts
  FROM (SELECT id, osm_id, geometry, name, kind, category, importance, tags, area FROM site_feature
        UNION ALL
        SELECT id, osm_id, geometry, name, kind, category, importance, tags, area FROM site_made_base) s
       LEFT JOIN site_part p ON p.site_id = s.id
       LEFT JOIN site_part_count c ON c.base_id = s.id;
