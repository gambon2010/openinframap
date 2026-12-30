-- Fork: France's depots and what they're used for (docs/plans/archive/depots.md): the ICPE
-- register's large warehouses (extra.warehouse), each with its use, how sure it is and
-- what says so. Drawn by Tegola's depots map (tegola/layers.fork.yml).
--
-- After extra.sql and depot-uses.sql (with depot-findings-*.sql), before search.sql (which
-- finds them, and is made again after this); run by the build, rebuild-sql.sh and
-- scripts/extra_data.py.

-- The zoom a depot shows from, by its volume (m³): the largest first.
CREATE OR REPLACE FUNCTION oim_depot_zoom(volume bigint) RETURNS integer LANGUAGE sql IMMUTABLE AS $$
    SELECT CASE WHEN volume >= 300000 THEN 6 WHEN volume >= 100000 THEN 8 ELSE 10 END
$$;

-- The approved food sites by SIRET: whether one is a cold store ("0(CS)").
CREATE TEMP TABLE food_company AS
SELECT siret, CASE WHEN bool_or(activities LIKE '%0(CS)%') THEN 'food_cold' ELSE 'food' END AS use
  FROM extra.food_site GROUP BY siret;
CREATE UNIQUE INDEX ON food_company (siret);

-- The other companies registered at a warehouse's very address, of a trade that has
-- depots (makers, wholesalers, online shops, carriers, warehousing): who may be in it.
-- Half a kilometre each way holds any address of its street number.
CREATE TEMP TABLE also_registered AS
SELECT w.aiot, string_agg(DISTINCT c.name, ', ' ORDER BY c.name) AS names
  FROM extra.warehouse w
       CROSS JOIN LATERAL ST_Transform(w.geometry, 4326) AS place
       JOIN extra.company c
         ON point(c.lon, c.lat) <@ box(point(ST_X(place) - 0.01, ST_Y(place) - 0.007),
                                       point(ST_X(place) + 0.01, ST_Y(place) + 0.007))
        AND c.commune = w.insee AND c.address LIKE w.street_number || ' %'
        AND c.address ~* ('\m' || w.street_word || '$')
 WHERE c.closed IS NULL AND c.siret IS DISTINCT FROM w.siret
   AND c.activity ~ '^(1|2|3[0-3]|46|47\.(1|9)|49\.4|52\.(1|29)|53)'
   AND c.siret / 100000 IS DISTINCT FROM w.siret / 100000 AND upper(c.name) <> upper(w.name)
 GROUP BY w.aiot;

DROP TABLE IF EXISTS depot CASCADE;
CREATE TABLE depot (
    id bigint PRIMARY KEY,           -- the register's number, or its company's SIRET
    name text NOT NULL,              -- the operator, as registered
    use text NOT NULL,               -- depot-uses.sql's, or unknown
    basis text,                      -- document, words, name, web (found by hand); food_list, activity
    goods text,
    tenants text,
    why text,                        -- the sentence that says so
    said date,
    url text,
    activity text,                   -- its company's, in words
    company_closed date,             -- its company has left since
    also_here text,
    rubriques text[] NOT NULL,
    volume bigint,                   -- m³, as registered
    building_area integer,           -- m², of a smaller one's building
    seveso text,
    commune text,
    from_zoom smallint NOT NULL,
    geometry geometry(Point, 3857) NOT NULL
);

INSERT INTO depot (id, name, use, basis, goods, tenants, why, said, url, activity, company_closed,
                   also_here, rubriques, volume, seveso, commune, from_zoom, geometry)
SELECT w.aiot, w.name,
       coalesce(found.use, maker.use, food.use, declared.use, 'unknown'),
       CASE WHEN found.use IS NOT NULL THEN found.basis
            WHEN maker.use IS NULL AND food.use IS NOT NULL THEN 'food_list'
            WHEN declared.use IS NOT NULL THEN 'activity' END,
       found.goods, found.tenants, found.why, found.said, found.url,
       activity.label, company.closed, also.names, w.rubriques, w.volume,
       nullif(w.seveso, 'Non Seveso'), w.commune, oim_depot_zoom(w.volume), w.geometry
  FROM extra.warehouse w
       LEFT JOIN depot_finding found ON found.depot = w.aiot
       LEFT JOIN extra.company company ON company.siret = w.siret
       LEFT JOIN extra.activity activity ON activity.code = company.activity
       LEFT JOIN food_company food ON food.siret = w.siret
       LEFT JOIN LATERAL (SELECT use FROM depot_activity a WHERE company.activity ~ a.activities
                           ORDER BY rank LIMIT 1) declared ON true
       -- A factory approved for food is still a factory.
       LEFT JOIN LATERAL (SELECT declared.use WHERE declared.use = 'factory') maker ON true
       LEFT JOIN also_registered also ON also.aiot = w.aiot;

CREATE INDEX depot_geometry ON depot USING gist (geometry);
ANALYZE depot;
