-- Fork: which OpenStreetMap object each entry of an official list (extra.official_place:
-- health places, shelters, fuel stations) is about, the surest clue first
-- (docs/plans/archive/official-sites.md, rule 1, with how right each clue is). After the extra
-- data's tables; official-sites.sql puts the result on the map.

CREATE EXTENSION IF NOT EXISTS unaccent;

-- How far (real metres) an entry's position may be from its place's, by clue: the same
-- company or phone number, the same name, inside another place, nothing but the kind.
CREATE OR REPLACE FUNCTION oim_tie_reach(clue text) RETURNS float LANGUAGE sql IMMUTABLE AS $$
    SELECT CASE clue WHEN 'company' THEN 1000.0 WHEN 'phone' THEN 1000.0 WHEN 'name' THEN 400.0
                     WHEN 'same_body' THEN 300.0 WHEN 'inside' THEN 30.0 ELSE 50.0 END
$$;

-- The words of a name that tell it from others of its kind, without accents.
CREATE OR REPLACE FUNCTION oim_telling_words(name text) RETURNS text[]
LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
    SELECT coalesce(array_agg(DISTINCT word), '{}')
      FROM regexp_split_to_table(regexp_replace(lower(unaccent(coalesce(name, ''))), '\mste?\M', 'saint', 'g'), '[^a-z0-9]+') word
     WHERE length(word) > 2
       AND word <> ALL (ARRAY[
           'les', 'des', 'aux', 'sur', 'sous', 'pour', 'site', 'service', 'antenne', 'groupe', 'association', 'etablissement',
           'sarl', 'sas', 'selarl', 'selas', 'pharmacie', 'grande', 'mutualiste', 'laboratoire', 'laboratoires', 'labo', 'lbm',
           'biologie', 'analyses', 'medicale', 'medicales', 'medical', 'sante', 'soins', 'centre', 'centres', 'hospitalier',
           'hopital', 'clinique', 'chu', 'universitaire', 'dialyse', 'unite', 'pole', 'maison', 'maisons', 'msp',
           'pluridisciplinaire', 'pluriprofessionnelle', 'polyvalent', 'dentaire', 'ehpad', 'ehpa', 'residence', 'residences',
           'retraite', 'foyer', 'logement', 'accueil', 'hebergement', 'personnes', 'agees', 'sociale', 'social', 'enfants',
           'jeunes', 'travailleurs', 'relais', 'pension', 'famille',
           -- Laboratories' chains.
           'biogroup', 'cerballiance', 'synlab', 'inovie', 'eurofins', 'unilabs', 'bioclinic', 'labosud', 'dyomedea', 'labio'])
$$;

-- A French phone number's last nine digits, however it's written; the first of several.
CREATE OR REPLACE FUNCTION oim_phone_digits(phone text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
    SELECT nullif(right(regexp_replace(split_part(coalesce(phone, ''), ';', 1), '\D', '', 'g'), 9), '')
$$;

-- An address's house number, and its street's last word: enough to tell two writings of
-- one address ("5 PL DU MAL DE LATTRE DE TASSIGNY") within a postcode.
CREATE OR REPLACE FUNCTION oim_address_key(address text) RETURNS text
LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
    SELECT substring(address FROM '^\s*(\d+)') || ' ' || substring(lower(unaccent(address)) FROM '([a-z0-9]+)[^a-z0-9]*$')
$$;

-- The lists' entries, placed as well as can be: an address the register didn't find on
-- the map is where its company's is, when that's the same number, street and postcode, or
-- when both put it in the same place, to oim_agreed_reach.
CREATE OR REPLACE FUNCTION oim_agreed_reach() RETURNS float LANGUAGE sql IMMUTABLE AS $$ SELECT 100.0 $$;
DROP TABLE IF EXISTS official_entry CASCADE;
CREATE TABLE official_entry AS
SELECT p.source, p.number, p.kind, p.siren, p.siret, oim_phone_digits(p.phone) AS phone, oim_telling_words(p.name) AS words,
       p.exact OR at_company.geometry IS NOT NULL AS exact, c.closed IS NOT NULL AS company_closed,
       coalesce(at_company.geometry, p.geometry) AS geometry
  FROM extra.official_place p
       LEFT JOIN extra.company c ON c.siret = p.siret
       LEFT JOIN LATERAL (
           SELECT geometry FROM ST_Transform(ST_SetSRID(ST_MakePoint(c.lon, c.lat), 4326), 3857) AS geometry
            WHERE NOT p.exact AND NOT c.rough AND c.postcode = p.postcode
              AND (oim_address_key(c.address) = oim_address_key(p.address)
                   OR ST_DWithin(geometry, p.geometry, oim_units(oim_agreed_reach(), p.geometry)))) at_company ON true;
CREATE UNIQUE INDEX official_entry_number ON official_entry (number, source);
CREATE INDEX official_entry_geometry ON official_entry USING gist (geometry);
ANALYZE official_entry;

-- The lists' kinds an object can be (a clinic may be a hospital's or a health centre).
CREATE OR REPLACE FUNCTION oim_official_kinds(tags jsonb, name text) RETURNS text[]
LANGUAGE sql IMMUTABLE AS $$
    SELECT array_remove(ARRAY[
        CASE WHEN 'pharmacy' IN (tags->>'amenity', tags->>'healthcare') THEN 'pharmacy' END,
        CASE WHEN tags->>'amenity' = 'fuel' THEN 'fuel' END,
        CASE WHEN tags->>'healthcare' = 'laboratory' THEN 'laboratory' END,
        CASE WHEN tags->>'healthcare' = 'dialysis' OR (tags->>'amenity' IN ('clinic', 'hospital') AND name ~* 'dialyse') THEN 'dialysis' END,
        CASE WHEN tags->>'healthcare' = 'blood_donation' THEN 'blood_donation' END,
        CASE WHEN tags->>'amenity' IN ('hospital', 'clinic') OR tags->>'healthcare' IN ('hospital', 'clinic') THEN 'hospital' END,
        CASE WHEN name ~* 'imagerie|radiolog|infirmier|psycho|cegidd|\mcmp\M' THEN NULL
             WHEN tags->>'healthcare' = 'centre' OR tags->>'amenity' = 'clinic' THEN 'health_centre'
             WHEN (tags->>'amenity' = 'doctors' OR tags ? 'healthcare') AND name ~* '(maison|centre|p[oô]le).*(sant|m[ée]dical)|\mMSP\M' THEN 'health_centre' END,
        CASE WHEN tags->>'social_facility' IN ('nursing_home', 'assisted_living') OR tags->>'amenity' = 'nursing_home' THEN 'nursing_home'
             WHEN tags->>'social_facility' = 'group_home' AND (tags->>'social_facility:for' ~ 'senior' OR name ~* 'ehpad|retraite') THEN 'nursing_home' END,
        CASE WHEN tags->>'social_facility' IN ('group_home', 'shelter') THEN 'shelter' END], NULL)
$$;

-- OpenStreetMap's side.
DROP TABLE IF EXISTS official_object CASCADE;
CREATE TABLE official_object AS
SELECT osm_id, kinds, point AS geometry, coalesce(o.geometry, point) AS outline, oim_telling_words(name) AS words,
       string_to_array(replace(coalesce(tags->>'ref:FR:FINESS', tags->>'ref:FR:prix-carburants', ''), ' ', ''), ';') AS numbers,
       CASE WHEN tags->>'ref:FR:SIRET' ~ '^\d{14}$' THEN (tags->>'ref:FR:SIRET')::bigint END AS siret,
       oim_phone_digits(coalesce(tags->>'phone', tags->>'contact:phone')) AS phone,
       -- Whether it carries an open entry's number.
       EXISTS (SELECT 1 FROM unnest(string_to_array(replace(coalesce(tags->>'ref:FR:FINESS', tags->>'ref:FR:prix-carburants', ''), ' ', ''), ';')) own
                       JOIN official_entry e ON e.number = own) AS numbered,
       'site' = ANY ("is") AS is_site, coalesce(ST_Area(o.geometry), 0) AS area
  FROM osm_object o CROSS JOIN LATERAL oim_official_kinds(tags, name) AS kinds
 WHERE (tags ?| ARRAY['healthcare', 'social_facility']
        OR tags->>'amenity' IN ('fuel', 'pharmacy', 'hospital', 'clinic', 'doctors', 'nursing_home'))
   AND kinds <> '{}'
    OR tags ?| ARRAY['ref:FR:FINESS', 'ref:FR:prix-carburants'];
CREATE UNIQUE INDEX official_object_osm_id ON official_object (osm_id);
CREATE INDEX official_object_geometry ON official_object USING gist (geometry);
CREATE INDEX official_object_outline ON official_object USING gist (outline);
CREATE INDEX official_object_numbers ON official_object USING gin (numbers);
ANALYZE official_object;

-- Each entry and the objects that could be its place, with what they share: those with
-- its number wherever they are, those of its kind nearby but another entry's.
CREATE TEMP TABLE candidate AS
WITH entry AS MATERIALIZED (
    SELECT *, oim_units(1, geometry) AS metre FROM official_entry
)
SELECT e.source, e.number, o.osm_id, true AS same_number, e.kind = ANY (o.kinds) AS same_kind, false AS same_company,
       false AS same_phone, false AS same_name, ST_Distance(o.geometry, e.geometry) / e.metre AS metres
  FROM entry e JOIN official_object o ON o.numbers @> ARRAY[e.number]
UNION ALL
SELECT e.source, e.number, o.osm_id, false, true, coalesce(o.siret = e.siret, false), coalesce(o.phone = e.phone, false),
       o.words <> '{}' AND e.words <> '{}' AND (o.words <@ e.words OR e.words <@ o.words),
       ST_Distance(o.geometry, e.geometry) / e.metre
  FROM entry e
       JOIN official_object o ON o.geometry && ST_Expand(e.geometry, oim_tie_reach('phone') * e.metre) AND e.kind = ANY (o.kinds)
 WHERE NOT o.numbered AND ST_DWithin(o.geometry, e.geometry, oim_tie_reach('phone') * e.metre);
CREATE INDEX ON candidate (source, number);
ANALYZE candidate;

-- What each clue says, when it says one object for one entry, or its own number; the
-- surest first (rank). A number far from its entry's address, with an unnumbered match
-- at that address: the place has moved and the map has both (rank 0).
DROP TABLE IF EXISTS official_tie CASCADE;
CREATE TABLE official_tie AS
WITH clue AS (
    SELECT 1 AS rank, 'number' AS clue, source, number, osm_id, metres, same_kind FROM candidate WHERE same_number
    UNION ALL
    SELECT 2, 'company', source, number, osm_id, metres, true FROM candidate WHERE same_company
    UNION ALL
    SELECT 3, 'phone', source, number, osm_id, metres, true FROM candidate WHERE same_phone
    UNION ALL
    SELECT 4, 'name', source, number, osm_id, metres, true FROM candidate WHERE same_name AND metres < oim_tie_reach('name')
    UNION ALL
    -- Nothing but the kind: not for those often side by side, or of several sorts.
    SELECT 5, 'kind', c.source, c.number, c.osm_id, c.metres, true
      FROM candidate c JOIN official_entry e USING (source, number)
     WHERE NOT c.same_number AND c.metres < oim_tie_reach('kind') AND e.kind NOT IN ('hospital', 'health_centre')
), single AS (
    SELECT clue.*, count(*) OVER (PARTITION BY rank, source, number) AS objects,
           count(*) OVER (PARTITION BY rank, osm_id) AS entries
      FROM clue
), said AS (
    SELECT * FROM single WHERE rank = 1 OR (objects = 1 AND entries = 1)
), moved AS (
    SELECT DISTINCT here.source, here.number, here.osm_id, here.metres
      FROM said here
     WHERE here.rank BETWEEN 2 AND 4 AND here.metres < oim_tie_reach('kind')
       AND EXISTS (SELECT 1 FROM said far WHERE far.rank = 1 AND far.source = here.source AND far.number = here.number)
       AND NOT EXISTS (SELECT 1 FROM said close WHERE close.rank = 1 AND close.source = here.source AND close.number = here.number
                                                  AND close.metres < 2 * oim_tie_reach('kind'))
), best AS (
    SELECT -1 AS rank, 'checked' AS clue, source, number, osm_id, NULL::float AS metres, true AS same_kind
      FROM official_checked WHERE verdict = 'place'
    UNION ALL
    SELECT 0 AS rank, 'moved' AS clue, source, number, osm_id, metres, true AS same_kind FROM moved
    UNION ALL
    SELECT rank, clue, source, number, osm_id, metres, same_kind FROM said
)
SELECT DISTINCT ON (b.source, b.number) b.source, b.number, b.osm_id, b.clue, b.metres
  FROM best b JOIN official_object o USING (osm_id)
 -- Settled by hand as no such object's.
 WHERE NOT EXISTS (SELECT 1 FROM official_checked c
                    WHERE c.source = b.source AND c.number = b.number AND c.verdict <> 'place')
 -- Of several objects with one number: the one of its kind, a site, its outline.
 ORDER BY b.source, b.number, b.rank, b.same_kind DESC, o.is_site DESC, o.area DESC, b.metres;
CREATE UNIQUE INDEX official_tie_entry ON official_tie (source, number);
CREATE INDEX official_tie_object ON official_tie (osm_id);

-- An entry of the same body and kind as one already tied, on the same spot (a
-- hospital's units, a home's two licences): the same place.
INSERT INTO official_tie
SELECT DISTINCT ON (e.source, e.number) e.source, e.number, t.osm_id, 'same_body', ST_Distance(o.geometry, e.geometry)
  FROM official_entry e
       JOIN official_entry tied ON tied.source = e.source AND tied.siren = e.siren AND tied.kind = e.kind AND tied.number <> e.number
       JOIN official_tie t ON t.source = tied.source AND t.number = tied.number
       JOIN official_object o ON o.osm_id = t.osm_id
 WHERE NOT EXISTS (SELECT 1 FROM official_tie own WHERE own.source = e.source AND own.number = e.number)
   AND NOT EXISTS (SELECT 1 FROM official_checked c WHERE c.source = e.source AND c.number = e.number)
   AND (ST_DWithin(tied.geometry, e.geometry, oim_units(oim_tie_reach('kind'), e.geometry))
        OR e.kind = 'hospital' AND ST_DWithin(o.geometry, e.geometry, oim_units(oim_tie_reach('same_body'), e.geometry)))
 ORDER BY e.source, e.number, ST_Distance(o.geometry, e.geometry);

-- A hospital's entry inside another place of care (a unit of one body in another's hospital,
-- a long-stay ward beside its nursing home): in that place's card.
INSERT INTO official_tie
SELECT DISTINCT ON (e.source, e.number) e.source, e.number, o.osm_id, 'inside', ST_Distance(o.outline, e.geometry)
  FROM official_entry e
       JOIN official_object o ON o.kinds && ARRAY['hospital', 'nursing_home']
                             AND ST_DWithin(o.outline, e.geometry, oim_units(oim_tie_reach('inside'), e.geometry))
 WHERE e.kind = 'hospital'
   AND NOT EXISTS (SELECT 1 FROM official_tie own WHERE own.source = e.source AND own.number = e.number)
   AND NOT EXISTS (SELECT 1 FROM official_checked c WHERE c.source = e.source AND c.number = e.number)
 ORDER BY e.source, e.number, 'hospital' = ANY (o.kinds) DESC, ST_Distance(o.outline, e.geometry), o.area DESC;

-- A fuel station registered again (a new owner): on the spot of one the map has.
INSERT INTO official_tie
SELECT DISTINCT ON (e.source, e.number) e.source, e.number, o.osm_id, 'registered_again', ST_Distance(o.geometry, e.geometry)
  FROM official_entry e
       JOIN official_object o ON 'fuel' = ANY (o.kinds) AND ST_DWithin(o.geometry, e.geometry, oim_units(oim_tie_reach('kind'), e.geometry))
 WHERE e.kind = 'fuel'
   AND NOT EXISTS (SELECT 1 FROM official_tie own WHERE own.source = e.source AND own.number = e.number)
 ORDER BY e.source, e.number, ST_Distance(o.geometry, e.geometry);
ANALYZE official_tie;
