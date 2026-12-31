-- Fork: infrastructure data from outside OpenStreetMap ("extra data"), e.g.
-- French distribution networks published by the network operators.
--
-- Filled by scripts/extra_data.py, one source at a time: importing a source
-- replaces everything it imported before, so re-running never duplicates rows.
-- Overlaps with OpenStreetMap are kept for now (filtering them is the next step).
-- Safe to run more than once.

CREATE SCHEMA IF NOT EXISTS extra;

-- One row per imported source: what it is, its licence and when it was imported.
CREATE TABLE IF NOT EXISTS extra.source (
    source text PRIMARY KEY,         -- e.g. fr-agence-ore
    name text NOT NULL,
    country text,
    licence text NOT NULL,
    attribution text NOT NULL,      -- shown on the map
    url text,
    area text,                      -- what was imported, e.g. "departments 67, 68"
    features integer,
    imported_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS extra.power_line (
    id bigserial PRIMARY KEY,
    source text NOT NULL REFERENCES extra.source ON DELETE CASCADE,
    operator text,                  -- the network operator, e.g. Enedis
    voltage_class text,             -- as published, e.g. BT (low), HTA (medium)
    location text,                  -- overhead or underground
    updated date,                   -- the source's own update date
    geometry geometry(LineString, 3857) NOT NULL
);

CREATE TABLE IF NOT EXISTS extra.power_substation (
    id bigserial PRIMARY KEY,
    source text NOT NULL REFERENCES extra.source ON DELETE CASCADE,
    operator text,
    name text,
    kind text,                      -- e.g. "HTA/BT" for a street-level substation
    updated date,
    geometry geometry(Point, 3857) NOT NULL
);

-- Pipelines (so far French gas distribution networks).
CREATE TABLE IF NOT EXISTS extra.pipeline (
    id bigserial PRIMARY KEY,
    source text NOT NULL REFERENCES extra.source ON DELETE CASCADE,
    operator text,
    substance text NOT NULL,        -- as in OSM: gas, ...
    pressure text,                  -- as published, e.g. "Moyenne pression"; NULL if unknown
    updated date,
    geometry geometry(LineString, 3857) NOT NULL
);
CREATE INDEX IF NOT EXISTS extra_pipeline_geometry ON extra.pipeline USING gist (geometry);
CREATE INDEX IF NOT EXISTS extra_pipeline_source ON extra.pipeline (source);

-- Sites (so far French biomethane injection points; ICPE sites next).
CREATE TABLE IF NOT EXISTS extra.facility (
    id bigserial PRIMARY KEY,
    source text NOT NULL REFERENCES extra.source ON DELETE CASCADE,
    kind text NOT NULL,             -- e.g. biomethane_injection
    name text,
    operator text,
    capacity numeric,
    capacity_unit text,             -- e.g. GWh/year
    opened date,
    details jsonb,                  -- other published fields, shown in the popup
    updated date,
    geometry geometry(Point, 3857) NOT NULL
);
CREATE INDEX IF NOT EXISTS extra_facility_geometry ON extra.facility USING gist (geometry);
CREATE INDEX IF NOT EXISTS extra_facility_source ON extra.facility (source, kind);

CREATE INDEX IF NOT EXISTS extra_power_line_geometry ON extra.power_line USING gist (geometry);
CREATE INDEX IF NOT EXISTS extra_power_line_source ON extra.power_line (source);
CREATE INDEX IF NOT EXISTS extra_power_substation_geometry ON extra.power_substation USING gist (geometry);
CREATE INDEX IF NOT EXISTS extra_power_substation_source ON extra.power_substation (source);

-- How many of a source's features are kept out of the database (Agence ORE's lines and
-- pipes: data/local/extra/agence-ore/, drawn from fr-agence-ore.pmtiles).
ALTER TABLE extra.source ADD COLUMN IF NOT EXISTS kept_features integer;

-- What a source's features were last checked against for what OpenStreetMap already
-- has: the OpenStreetMap data's date and the checking rules' fingerprint
-- (scripts/extradata/checked.py); a build with the same skips the check.
ALTER TABLE extra.source ADD COLUMN IF NOT EXISTS checked_against text;

-- How many of a source's features were removed because OpenStreetMap already has them.
ALTER TABLE extra.source ADD COLUMN IF NOT EXISTS osm_duplicates integer;
-- ... per dataset (re-importing one replaces its count); osm_duplicates is their sum.
ALTER TABLE extra.source ADD COLUMN IF NOT EXISTS duplicates jsonb;

-- Duplicates of OpenStreetMap: the OSM data is kept as it is, and extra features it
-- already has are deleted. Distances in real metres (schema/fork/distances.sql). Measured on a sample around Pontivy: matches are clear-cut
-- (overhead HTA lines are mostly 0% or 100% covered, substations are within a few
-- metres or more than 50 m away).

-- Lines: deleted when at least 80% of their length is within 10 m of OSM lines of
-- the same voltage class (or no voltage) and the same placement: an underground
-- cable next to an OSM overhead line is usually a different line (the overhead
-- one was buried, or both run along the same road).
CREATE OR REPLACE FUNCTION extra.remove_osm_duplicate_lines(src text, loc text, cls text)
RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE removed bigint;
BEGIN
    CREATE TEMP TABLE IF NOT EXISTS extra_osm_line (geometry geometry(LineString, 3857));
    TRUNCATE extra_osm_line;
    INSERT INTO extra_osm_line
        SELECT o.geometry FROM osm_power_line o
         WHERE (o.voltage IS NULL OR o.voltage = '' OR CASE cls
                    WHEN 'BT' THEN convert_voltage(o.voltage) <= 1000
                    WHEN 'HTA' THEN convert_voltage(o.voltage) > 1000 AND convert_voltage(o.voltage) <= 50000
                    ELSE false END)
           AND (coalesce(o.location, '') IN ('underground', 'underwater')
                OR (o.type IN ('cable', 'minor_cable') AND coalesce(o.location, '') = ''))
               = (loc = 'underground');
    CREATE INDEX IF NOT EXISTS extra_osm_line_geometry ON extra_osm_line USING gist (geometry);
    ANALYZE extra_osm_line;

    DELETE FROM extra.power_line e
     WHERE e.source = src AND e.location = loc AND e.voltage_class = cls
       AND ST_Length(e.geometry) > 0
       AND EXISTS (SELECT 1 FROM extra_osm_line o WHERE ST_DWithin(o.geometry, e.geometry, 10 * oim_max_stretch())
         AND ST_DWithin(o.geometry, e.geometry, oim_units(10, e.geometry)))
       AND (SELECT ST_Length(ST_Intersection(e.geometry, ST_Union(ST_Buffer(o.geometry, oim_units(10, e.geometry)))))
              FROM extra_osm_line o WHERE ST_DWithin(o.geometry, e.geometry, 10 * oim_max_stretch())
                AND ST_DWithin(o.geometry, e.geometry, oim_units(10, e.geometry)))
           >= 0.8 * ST_Length(e.geometry);
    GET DIAGNOSTICS removed = ROW_COUNT;
    RETURN removed;
END $$;

-- Substations (street-level HTA/BT): deleted when within 17 m of an OSM small
-- substation (not a big one, which can contain a street transformer without
-- being it), a transformer, or a pole carrying a transformer.
CREATE OR REPLACE FUNCTION extra.remove_osm_duplicate_substations(src text)
RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE removed bigint;
BEGIN
    DELETE FROM extra.power_substation e
     WHERE e.source = src
       AND (EXISTS (SELECT 1 FROM osm_power_substation s
                     WHERE ST_DWithin(s.geometry, e.geometry, 17 * oim_max_stretch())
                       AND ST_DWithin(s.geometry, e.geometry, oim_units(17, e.geometry))
                       AND coalesce(s.substation, '') IN ('minor_distribution', '', 'yes', 'transformer')
                       AND oim_ground_area(s.geometry) < 900)
            OR EXISTS (SELECT 1 FROM osm_power_switchgear t
                        WHERE t.type = 'transformer' AND ST_DWithin(t.geometry, e.geometry, 17 * oim_max_stretch())
                          AND ST_DWithin(t.geometry, e.geometry, oim_units(17, e.geometry)))
            OR EXISTS (SELECT 1 FROM osm_power_tower p
                        WHERE ST_DWithin(p.geometry, e.geometry, 17 * oim_max_stretch())
                          AND ST_DWithin(p.geometry, e.geometry, oim_units(17, e.geometry))
                          AND p.tags ? 'transformer' AND p.tags -> 'transformer' <> 'no'));
    GET DIAGNOSTICS removed = ROW_COUNT;
    RETURN removed;
END $$;

-- Pipelines: deleted when at least 80% of their length is within 10 m of OSM
-- pipelines of the same substance (or none).
CREATE OR REPLACE FUNCTION extra.remove_osm_duplicate_pipelines(src text, subst text)
RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE removed bigint;
BEGIN
    CREATE TEMP TABLE IF NOT EXISTS extra_osm_pipeline (geometry geometry(LineString, 3857));
    TRUNCATE extra_osm_pipeline;
    INSERT INTO extra_osm_pipeline
        SELECT o.geometry FROM osm_pipeline o
         WHERE coalesce(o.substance, '') IN ('', subst)
            OR (subst = 'gas' AND o.substance IN ('natural_gas', 'cng', 'lpg', 'lng'));
    CREATE INDEX IF NOT EXISTS extra_osm_pipeline_geometry ON extra_osm_pipeline USING gist (geometry);
    ANALYZE extra_osm_pipeline;

    DELETE FROM extra.pipeline e
     WHERE e.source = src AND e.substance = subst
       AND ST_Length(e.geometry) > 0
       AND EXISTS (SELECT 1 FROM extra_osm_pipeline o WHERE ST_DWithin(o.geometry, e.geometry, 10 * oim_max_stretch())
         AND ST_DWithin(o.geometry, e.geometry, oim_units(10, e.geometry)))
       AND (SELECT ST_Length(ST_Intersection(e.geometry, ST_Union(ST_Buffer(o.geometry, oim_units(10, e.geometry)))))
              FROM extra_osm_pipeline o WHERE ST_DWithin(o.geometry, e.geometry, 10 * oim_max_stretch())
                AND ST_DWithin(o.geometry, e.geometry, oim_units(10, e.geometry)))
           >= 0.8 * ST_Length(e.geometry);
    GET DIAGNOSTICS removed = ROW_COUNT;
    RETURN removed;
END $$;

-- ICPE sites (Géorisques): OSM maps wind farms (turbines and plants) and power
-- plants; it doesn't record Seveso status. Measured on France: 75% of ICPE wind
-- farms are within 500 m of an OSM wind turbine (often on one). Deleted: wind farms
-- within ~500 m of an OSM wind turbine or wind plant, and non-Seveso sites within
-- ~100 m of an OSM combustion or waste power plant (an incinerator, a biomass or gas
-- plant: the same installation). Not solar, hydro, nuclear or battery plants: a
-- solar farm on a quarry, landfill or warehouse roof isn't the ICPE site under it
-- (165 of the first ~625 matches were solar). Seveso sites are always kept.
CREATE OR REPLACE FUNCTION extra.remove_osm_duplicate_icpe(src text)
RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE removed bigint;
BEGIN
    DELETE FROM extra.facility f
     WHERE f.source = src AND f.kind = 'icpe'
       AND ((f.details->>'category' = 'wind'
             AND (EXISTS (SELECT 1 FROM osm_power_generator g
                           WHERE g.tags->'generator:source' = 'wind' AND ST_DWithin(g.geometry, f.geometry, 500 * oim_max_stretch())
                             AND ST_DWithin(g.geometry, f.geometry, oim_units(500, f.geometry)))
                  OR EXISTS (SELECT 1 FROM osm_power_plant p
                              WHERE p.tags->'plant:source' = 'wind' AND ST_DWithin(p.geometry, f.geometry, 500 * oim_max_stretch())
                                AND ST_DWithin(p.geometry, f.geometry, oim_units(500, f.geometry)))))
            OR (f.details->>'category' NOT IN ('seveso_high', 'seveso_low')
                AND EXISTS (SELECT 1 FROM osm_power_plant p
                             WHERE ST_DWithin(p.geometry, f.geometry, 100 * oim_max_stretch())
                               AND ST_DWithin(p.geometry, f.geometry, oim_units(100, f.geometry))
                               AND p.tags->'plant:source' ~ '(^|;)(waste|biomass|biogas|gas|oil|coal|biofuel)(;|$)')));
    GET DIAGNOSTICS removed = ROW_COUNT;
    RETURN removed;
END $$;

-- French communes: outlines and a short code each ("WIS" for Wisches, unique within
-- its département), to number buildings per commune (web-backend building_numbers/).
CREATE TABLE IF NOT EXISTS extra.commune (
    id bigserial PRIMARY KEY,
    source text NOT NULL REFERENCES extra.source ON DELETE CASCADE,
    code text NOT NULL,             -- INSEE code
    name text NOT NULL,
    abbreviation text NOT NULL,
    geometry geometry(MultiPolygon, 3857) NOT NULL
);
CREATE INDEX IF NOT EXISTS extra_commune_geometry ON extra.commune USING gist (geometry);

-- France's radio sites (the ANFR's installations over 5 W: scripts/extradata/anfr.py),
-- a support each (93,000 in France): its ANFR numbers (the support's, its stations'), nature (a pylon, a roof, a water tower), height,
-- address, what its transmitters are for (service: the most telling; services: all,
-- in that order: radio_network, broadcast, railway, maritime, aviation, radar,
-- satellite, link, mobile, other), their systems and operators. Drawn by Tegola's
-- extra_radio_site, searched by web-backend search/radio.py.
CREATE TABLE IF NOT EXISTS extra.radio_site (
    id bigserial PRIMARY KEY,
    source text NOT NULL REFERENCES extra.source ON DELETE CASCADE,
    support integer NOT NULL,       -- the ANFR's support number (Cartoradio's)
    stations text[] NOT NULL,       -- its stations' ANFR numbers ("0010030350")
    nature text,
    height real,                    -- metres
    address text,
    insee text,                     -- its commune's INSEE code
    service text NOT NULL,
    services text[] NOT NULL,
    systems text[] NOT NULL,        -- "PMR", "FM", "LTE 800"...
    operators text[] NOT NULL,
    geometry geometry(Point, 3857) NOT NULL
);
CREATE INDEX IF NOT EXISTS extra_radio_site_geometry ON extra.radio_site USING gist (geometry);
CREATE INDEX IF NOT EXISTS extra_radio_site_support ON extra.radio_site (support);
CREATE INDEX IF NOT EXISTS extra_radio_site_stations ON extra.radio_site USING gin (stations);

-- Amateur radio repeaters and beacons (scripts/extradata/ref_repeaters.py), a row per
-- place: what stands there is in its details (web/src/fork/modules/landmarks). Drawn by
-- Tegola's extra_repeater.
CREATE TABLE IF NOT EXISTS extra.repeater_site (
    id bigserial PRIMARY KEY,
    source text NOT NULL REFERENCES extra.source ON DELETE CASCADE,
    locator text NOT NULL,          -- its place as amateurs write it ("JN38OI12AB")
    town text,
    altitude integer,               -- metres, as given
    callsigns text[] NOT NULL,      -- "F5ZAL"
    active boolean NOT NULL,        -- one of them at least is said to be
    -- Each: callsign, beacon, state, band, out and in (MHz), tone, mode, power.
    repeaters jsonb NOT NULL,
    geometry geometry(Point, 3857) NOT NULL
);
CREATE INDEX IF NOT EXISTS extra_repeater_site_geometry ON extra.repeater_site USING gist (geometry);

-- The radio sites' services in French and English, for "a kind near a place" (web-
-- backend search/nearby.py: "relais près de Molsheim", "repeater near Colmar").
DROP TABLE IF EXISTS extra.radio_service_word;
CREATE TABLE extra.radio_service_word (service text NOT NULL, fr text NOT NULL, en text NOT NULL);
INSERT INTO extra.radio_service_word (service, fr, en) VALUES
    ('radio_network', 'relais', 'repeater'), ('radio_network', 'relais radio', 'radio network'),
    ('broadcast', 'émetteur', 'transmitter'), ('broadcast', 'émetteur radio', 'broadcast transmitter'),
    ('railway', 'gsm-r', 'gsm-r'), ('radar', 'radar', 'radar'),
    ('mobile', 'antenne relais', 'mobile mast'), ('satellite', 'station satellite', 'satellite station');

-- France's large warehouses (the ICPE register's rubriques 1510 and 1511, over 500 t of
-- goods) and the sites approved for food (DGAL): what the depots are made from
-- (depots.sql; scripts/extradata/depots.py).
CREATE TABLE IF NOT EXISTS extra.warehouse (
    aiot bigint PRIMARY KEY,        -- the register's number
    source text NOT NULL REFERENCES extra.source ON DELETE CASCADE,
    siret bigint,                   -- its operator's establishment
    name text NOT NULL,             -- its operator: often a landlord
    commune text,
    insee text,
    street_number text,             -- with the street's last word: who else is there
    street_word text,
    rubriques text[] NOT NULL,      -- all it may hold or do, by number ("1510", "4331")
    volume bigint,                  -- m³, of its largest warehouse rubrique
    seveso text,
    updated date,
    geometry geometry(Point, 3857) NOT NULL
);
CREATE INDEX IF NOT EXISTS extra_warehouse_geometry ON extra.warehouse USING gist (geometry);
CREATE TABLE IF NOT EXISTS extra.food_site (
    approval text PRIMARY KEY,      -- "67.300.001"
    source text NOT NULL REFERENCES extra.source ON DELETE CASCADE,
    siret bigint NOT NULL,
    name text,
    activities text                 -- by section: 0(CS) a cold store, I(CP) meat cutting...
);
CREATE INDEX IF NOT EXISTS extra_food_site_siret ON extra.food_site (siret);

-- The official lists of places the map shows (health and social places, fuel stations:
-- scripts/extradata/finess.py, fuel_stations.py), a row an entry: site-records.sql ties
-- each to a place of the map.
CREATE TABLE IF NOT EXISTS extra.official_place (
    source text NOT NULL REFERENCES extra.source ON DELETE CASCADE,
    number text NOT NULL,           -- the list's: FINESS, the fuel prices'
    kind text NOT NULL,             -- the map's (site-kinds.sql)
    name text,
    siren bigint,                   -- who runs it: the company, its establishment
    siret bigint,
    phone text,
    address text,
    postcode text,
    town text,
    opened date,
    exact boolean NOT NULL,         -- placed at its address, not only its street or town
    details jsonb NOT NULL,         -- its category in words, who it's for, its fuels...
    geometry geometry(Point, 3857) NOT NULL,
    PRIMARY KEY (source, number)
);
CREATE INDEX IF NOT EXISTS extra_official_place_geometry ON extra.official_place USING gist (geometry);
CREATE INDEX IF NOT EXISTS extra_official_place_number ON extra.official_place (number);

-- France's addresses (the Base Adresse Nationale: scripts/extradata/ban.py), for the
-- search box ("12 rue de la Gare Molsheim": web-backend search/addresses.py). Each
-- street once (1.75 million in France), its addresses a number, suffix and position
-- each (26 million: kept small, the position as two reals, about a metre).
CREATE TABLE IF NOT EXISTS extra.address_street (
    id serial PRIMARY KEY,
    source text NOT NULL REFERENCES extra.source ON DELETE CASCADE,
    insee text NOT NULL,            -- its commune's INSEE code
    name text NOT NULL,             -- "Rue de la Gare"
    town text NOT NULL,             -- its commune's name, the former commune's in brackets
    postcodes text NOT NULL,        -- "67120" (a few, space-separated, where it has several)
    -- Its name, town and postcodes in lower case without accents, the words a query's
    -- are matched against.
    words text NOT NULL,
    lon real NOT NULL,              -- its first address's position, for "the nearest first"
    lat real NOT NULL
);
CREATE TABLE IF NOT EXISTS extra.address (
    street integer NOT NULL REFERENCES extra.address_street ON DELETE CASCADE,
    number integer NOT NULL,
    suffix text,                    -- "bis", "b"...
    lon real NOT NULL,
    lat real NOT NULL
);
CREATE INDEX IF NOT EXISTS extra_address_street_number ON extra.address (street, number);
CREATE INDEX IF NOT EXISTS extra_address_street_source ON extra.address_street (source);
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS unaccent;
CREATE INDEX IF NOT EXISTS extra_address_street_words ON extra.address_street USING gin (words gin_trgm_ops);
-- The nearest streets first, found by walking out from the map's centre.
CREATE INDEX IF NOT EXISTS extra_address_street_position ON extra.address_street USING gist (point(lon, lat));
-- Whether two names are the same but for case, accents, hyphens and spaces: a former
-- commune named as the one it merged into ("Lille" in Lille, "Vrigne aux Bois" in
-- Vrigne-aux-Bois) isn't written beside it.
CREATE OR REPLACE FUNCTION extra.same_name(a text, b text) RETURNS boolean
LANGUAGE sql STABLE AS $$
    SELECT regexp_replace(lower(unaccent(a)), '[^[:alnum:]]', '', 'g')
         = regexp_replace(lower(unaccent(b)), '[^[:alnum:]]', '', 'g')
$$;

-- France's companies' establishments (INSEE's SIRENE: scripts/extradata/sirene.py), open
-- and closed, for the search box (web-backend search/companies.py: "boulangerie paul
-- molsheim", a SIRET or SIREN): about 38 million with a position. Their name (the
-- sign, else the company's), the company's when it differs, activity (its NAF code),
-- address, dates and workforce band (INSEE's codes: "11" 10 to 19 employees).
CREATE TABLE IF NOT EXISTS extra.company (
    siret bigint PRIMARY KEY,
    source text NOT NULL REFERENCES extra.source ON DELETE CASCADE,
    name text NOT NULL,
    legal_name text,                -- the company's, when the establishment has a name of its own
    activity text,                  -- NAF rév. 2 code ("56.10A"), else none (older codes)
    address text,                   -- "12 RUE DE LA GARE", as registered
    postcode text,
    town text,
    opened date,
    closed date,                    -- none while open
    head_office boolean NOT NULL,
    workforce text,                 -- INSEE's band ("00", "01", "11"...), none when not known
    lon real NOT NULL,
    lat real NOT NULL,
    commune text,                   -- its commune's INSEE code ("67300")
    legal_form text,                -- its company's (extra.legal_form): "5710"
    category text,                  -- its company's size: 'PME', 'ETI', 'GE'
    rough boolean                   -- INSEE only knows its commune: placed anywhere in it
);
-- A database built before them: filled by the next import.
ALTER TABLE extra.company ADD COLUMN IF NOT EXISTS commune text;
ALTER TABLE extra.company ADD COLUMN IF NOT EXISTS legal_form text;
ALTER TABLE extra.company ADD COLUMN IF NOT EXISTS category text;
ALTER TABLE extra.company ADD COLUMN IF NOT EXISTS rough boolean;
-- Its indexes are made by the import, after loading (sirene.py: COMPANY_INDEXES).
-- The words a search matches: the name, the company's, the town and postcode, in lower
-- case without accents (immutable, for the index: unaccent's own function isn't).
CREATE EXTENSION IF NOT EXISTS unaccent;
CREATE OR REPLACE FUNCTION extra.company_words(name text, legal_name text, town text, postcode text)
RETURNS tsvector LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
    SELECT to_tsvector('simple', lower(public.unaccent('public.unaccent'::regdictionary,
                       concat_ws(' ', name, legal_name, town, postcode))))
$$;
-- Its names' words alone: a search needs one of them ("rennes" alone isn't every
-- company in Rennes: 300,000 sorted by distance took seconds).
CREATE OR REPLACE FUNCTION extra.company_name_words(name text, legal_name text)
RETURNS tsvector LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
    SELECT to_tsvector('simple', lower(public.unaccent('public.unaccent'::regdictionary,
                       concat_ws(' ', name, legal_name))))
$$;

-- The NAF rév. 2 activities' labels ("56.10A": "Restauration traditionnelle"), for the
-- companies' cards, and the wider ones each is in (its section "I", its division "56"),
-- for the companies' filters.
CREATE TABLE IF NOT EXISTS extra.activity (
    code text PRIMARY KEY,
    label text NOT NULL,
    division text,
    division_label text,
    section text,
    section_label text
);
ALTER TABLE extra.activity ADD COLUMN IF NOT EXISTS division text;
ALTER TABLE extra.activity ADD COLUMN IF NOT EXISTS division_label text;
ALTER TABLE extra.activity ADD COLUMN IF NOT EXISTS section text;
ALTER TABLE extra.activity ADD COLUMN IF NOT EXISTS section_label text;

-- Companies' legal forms ("5710": "SAS, société par actions simplifiée"): INSEE's codes,
-- the first digits their group.
CREATE TABLE IF NOT EXISTS extra.legal_form (
    code text PRIMARY KEY,
    label text NOT NULL
);

-- Metropolitan France's départements ("67": "Bas-Rhin").
CREATE TABLE IF NOT EXISTS extra.departement (
    code text PRIMARY KEY,
    name text NOT NULL
);

-- A person's number, made from what tells them apart (their key), so they keep it from
-- one import to the next as long as that doesn't change: 64 bits of its md5.
CREATE OR REPLACE FUNCTION extra.person_number(key text)
RETURNS bigint LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
    SELECT ('x' || left(md5(key), 16))::bit(64)::bigint
$$;

-- The people running France's companies (INPI's national business register, RNE:
-- scripts/extradata/inpi_rne.py; docs/plans/archive/company-officers.md), each once
-- (about 22 million, sole traders included), whatever the number of companies they run.
-- The register gives people no identifier: one person is the mandates whose fields here
-- are all the same, capitals aside, the town's name only without a commune code or
-- postcode (someone who moved between two filings is there twice). Without a birth date or
-- first name, a person is one company's only.
CREATE TABLE IF NOT EXISTS extra.person (
    id bigint PRIMARY KEY,          -- made from what tells them apart: the same from one import to the next
    source text NOT NULL REFERENCES extra.source ON DELETE CASCADE,
    last_name text NOT NULL,        -- as registered ("MARTIN")
    used_name text,                 -- the name they use, when another (a married name)
    first_names text,               -- "JEAN PAUL"
    born text,                      -- "1964-03": month and year only
    home_commune text,              -- where they live (never the street): the commune's INSEE code...
    home_postcode text,
    home_town text,                 -- ...and name (abroad: no code)
    -- Their companies (extradata/people.py, from extra.company): how many, and the main
    -- one's head office, an open one's if any, the newest; none when SIRENE hasn't it.
    companies integer NOT NULL DEFAULT 0,
    siret bigint,
    lon real,
    lat real,
    commune text,
    opened date,
    closed boolean,
    rough boolean
);
ALTER TABLE extra.person ADD COLUMN IF NOT EXISTS companies integer NOT NULL DEFAULT 0;
ALTER TABLE extra.person ADD COLUMN IF NOT EXISTS siret bigint;
ALTER TABLE extra.person ADD COLUMN IF NOT EXISTS lon real;
ALTER TABLE extra.person ADD COLUMN IF NOT EXISTS lat real;
ALTER TABLE extra.person ADD COLUMN IF NOT EXISTS commune text;
ALTER TABLE extra.person ADD COLUMN IF NOT EXISTS opened date;
ALTER TABLE extra.person ADD COLUMN IF NOT EXISTS closed boolean;
ALTER TABLE extra.person ADD COLUMN IF NOT EXISTS rough boolean;
-- Who runs each company: one row per current mandate (about 26 million), ceased
-- companies' too, held by a person or by a company (its SIREN, none for a foreign one,
-- and name).
CREATE TABLE IF NOT EXISTS extra.company_officer (
    siren integer NOT NULL,         -- the company run
    source text NOT NULL REFERENCES extra.source ON DELETE CASCADE,
    role text NOT NULL,             -- INPI's code (extra.officer_role): "30" gérant; "EI" a sole trader
    since date,                     -- seldom given
    person bigint REFERENCES extra.person ON DELETE CASCADE,
    officer_siren integer,          -- a company: its SIREN (none if foreign)...
    officer_name text,              -- ...and name
    CHECK ((person IS NOT NULL) <> (officer_siren IS NOT NULL OR officer_name IS NOT NULL))
);
-- Both tables' indexes are made by the import, after loading (inpi_rne_load.py: OFFICER_INDEXES).
-- A person's names' words, as company_words (immutable, for the index).
CREATE OR REPLACE FUNCTION extra.officer_words(last_name text, used_name text, first_names text)
RETURNS tsvector LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
    SELECT to_tsvector('simple', lower(public.unaccent('public.unaccent'::regdictionary,
                       concat_ws(' ', last_name, used_name, first_names))))
$$;

-- INPI's officers' roles and their labels ("30": "Gérant"), for the cards.
CREATE TABLE IF NOT EXISTS extra.officer_role (
    code text PRIMARY KEY,
    label text NOT NULL
);

-- France's elected officials (the Ministry of the Interior's register:
-- scripts/extradata/elected.py; docs/plans/archive/elected-officials.md): one row per mandate
-- (about 580,000), a person holding several in each. No identifier: names and date of
-- birth tell a person's mandates apart from a namesake's. Municipal and community
-- mandates have their list in the 2026 election (elected_lists.py), and its political
-- label when it had one.
CREATE TABLE IF NOT EXISTS extra.elected_mandate (
    source text NOT NULL REFERENCES extra.source ON DELETE CASCADE,
    kind text NOT NULL,             -- the register's file: 'cm' municipal, 'epci', 'cd', 'dep'...
    office text,                    -- "Maire", "1er adjoint au Maire", none for a councillor
    commune text,                   -- the commune's INSEE code, when the mandate has one
    area_code text,                 -- what it's for: the commune, EPCI's SIREN, canton...
    area_name text,                 -- "Molsheim", "Cc De La Région De Molsheim-Mutzig"
    last_name text NOT NULL,        -- "MARTIN"
    first_name text NOT NULL,       -- "Jean-Paul"
    sex text,                       -- 'M', 'F'
    born date,                      -- in full, as published (the cards show the year)
    profession text,                -- the socio-professional category's label
    mandate_since date,
    office_since date,
    label text,                     -- the list's label (extra.political_label), none if none
    list_name text,                 -- "Molsheim Ensemble"
    list_votes_pct real,            -- its share of the votes cast in the round it won seats
    elected_round smallint
);
-- Its indexes are made by the import, after loading (elected.py: MANDATE_INDEXES).
-- An elected official's number, their mandates' in common (names and date of birth, as
-- the register tells people apart): what the app asks a person's card by, without their
-- date of birth (web-backend elected.py). Days since 2000 rather than the date as text:
-- a date's text depends on the session's DateStyle, which an index can't.
CREATE OR REPLACE FUNCTION extra.elected_number(last_name text, first_name text, born date)
RETURNS bigint LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
    SELECT extra.person_number(
               last_name || '|' || first_name || '|' || coalesce((born - DATE '2000-01-01')::text, ''))
$$;

-- The election lists' political labels ("LDVC": "Divers centre"), for the cards.
CREATE TABLE IF NOT EXISTS extra.political_label (
    code text PRIMARY KEY,
    label text NOT NULL
);

-- IGN's 1:25 000 sheets (the SCAN 25's mosaic graph: scripts/extradata/ign_sheets.py),
-- each sheet's outline once, for the search box ("097_028", "carte molsheim": web-backend
-- search/sheets.py): IGN's current numbers (row_column), its title and edition's year.
CREATE TABLE IF NOT EXISTS extra.map_sheet (
    number text PRIMARY KEY,        -- "097_028"
    source text NOT NULL REFERENCES extra.source ON DELETE CASCADE,
    title text NOT NULL,            -- "MOLSHEIM"
    edition integer,                -- its edition's year
    geometry geometry(MultiPolygon, 3857) NOT NULL
);

-- French communes' postcodes (La Poste), for the search box ("67000" finds Strasbourg):
-- a row per commune and postcode (a commune can have several, a postcode several
-- communes).
CREATE TABLE IF NOT EXISTS extra.postcode (
    source text NOT NULL REFERENCES extra.source ON DELETE CASCADE,
    commune text NOT NULL,          -- its commune's INSEE code
    postcode text NOT NULL,
    PRIMARY KEY (postcode, commune)
);

-- The neighbourhoods of the larger French communes (INSEE's IRIS grouped by grand
-- quartier), each with a short code unique within its commune ("NEU" for Neudorf):
-- buildings are numbered per neighbourhood there ("STR-NEU-12").
CREATE TABLE IF NOT EXISTS extra.neighbourhood (
    id bigserial PRIMARY KEY,
    source text NOT NULL REFERENCES extra.source ON DELETE CASCADE,
    commune text NOT NULL,          -- its commune's INSEE code
    code text NOT NULL,             -- the commune's code and the grand quartier's two digits
    name text NOT NULL,
    abbreviation text NOT NULL,
    geometry geometry(MultiPolygon, 3857) NOT NULL
);
CREATE INDEX IF NOT EXISTS extra_neighbourhood_geometry ON extra.neighbourhood USING gist (geometry);

-- Paris, Lyon and Marseille are in the communes' outlines twice, overlapping: whole
-- (75056, 69123, 13055) and as their arrondissements (75101..75120, 69381..69389,
-- 13201..13216, which INSEE's IRIS, the neighbourhoods, belong to). Each reader keeps
-- one: the numbering the arrondissements, the street search the whole cities.
-- In the extra schema, as every function its views use: a rebuild saves and restores
-- that schema alone (lib/extra.sh), before this file runs again.
CREATE OR REPLACE FUNCTION extra.is_arrondissement(code text) RETURNS boolean
LANGUAGE sql IMMUTABLE AS $$ SELECT code ~ '^(751[0-9]{2}|6938[0-9]|132[0-9]{2})$' $$;
CREATE OR REPLACE FUNCTION extra.has_arrondissements(code text) RETURNS boolean
LANGUAGE sql IMMUTABLE AS $$ SELECT code IN ('75056', '69123', '13055') $$;

-- The areas buildings are numbered in: a commune's neighbourhoods, or the commune itself
-- when it has none (not Paris, Lyon or Marseille whole: their arrondissements' are); each with its label's start ("STR-NEU", "WIS"), the place it names
-- ("Neudorf Ouest, Strasbourg") and the codes a search by number matches ("str",
-- "neu"). Read by the background map's build (scripts/offline_maps/basemap.py: the
-- numbers) and the search (web-backend search/buildings.py).
CREATE OR REPLACE VIEW extra.numbering_area AS
SELECT n.code, c.abbreviation || '-' || n.abbreviation AS prefix, n.name || ', ' || c.name AS place,
       lower(c.abbreviation) AS commune_code, lower(n.abbreviation) AS neighbourhood_code, n.geometry
  FROM extra.neighbourhood n JOIN extra.commune c ON c.code = n.commune
UNION ALL
SELECT c.code, c.abbreviation, c.name, lower(c.abbreviation), '', c.geometry
  FROM extra.commune c
 WHERE NOT EXISTS (SELECT 1 FROM extra.neighbourhood n WHERE n.commune = c.code)
   AND NOT extra.has_arrondissements(c.code);
