-- Fork: the depots too small for the ICPE register (docs/plans/archive/depots.md), added to
-- the depot table (depots.sql, before this; search.sql after): the wholesalers and
-- warehousing companies (INSEE's SIRENE, extra.company) in a large building, and the
-- approved cold stores of such companies, wherever they are. A depot's id is its company's
-- SIRET, its use depot-uses.sql's or what was found by hand.

-- Those trades' companies where they are now, but those INSEE only knows the town of.
-- Agents (46.1) and scrap dealers (46.77) keep no goods of this kind.
CREATE TEMP TABLE goods_company AS
SELECT siret, name, activity, coalesce(nullif(workforce, 'NN'), '') AS workforce, town, opened,
       ST_Transform(ST_SetSRID(ST_MakePoint(lon, lat), 4326), 3857) AS geometry
  FROM extra.company
 WHERE closed IS NULL AND NOT coalesce(rough, false)
   AND activity ~ '^(46\.[2-6]|46\.7[1-6]|46\.90|52\.10)';
CREATE INDEX ON goods_company USING gist (geometry);
CREATE UNIQUE INDEX ON goods_company (siret);
ANALYZE goods_company;

-- The large buildings they're in, but one where the register has a depot already.
CREATE TEMP TABLE depot_building AS
SELECT b.osm_id, b.area, b.geometry, ST_Transform(b.geometry, 4326) AS shape
  FROM osm_large_building b
 WHERE EXISTS (SELECT 1 FROM goods_company c WHERE ST_Intersects(b.geometry, c.geometry))
   AND NOT EXISTS (SELECT 1 FROM extra.warehouse w
                    WHERE ST_DWithin(w.geometry, b.geometry, oim_units(50, b.geometry)));

-- One with more than eight companies is offices, a shopping centre or a city block.
DELETE FROM depot_building
 WHERE (SELECT count(*) FROM extra.company c
         WHERE c.closed IS NULL
           AND point(c.lon, c.lat) <@ box(point(ST_XMin(shape), ST_YMin(shape)),
                                          point(ST_XMax(shape), ST_YMax(shape)))
           AND ST_Intersects(shape, ST_SetSRID(ST_MakePoint(c.lon, c.lat), 4326))) > 8;
CREATE INDEX ON depot_building USING gist (geometry);
ANALYZE depot_building;

-- A building's depot: its largest company, a wholesaler before the warehousing company that
-- may run it for them. Between equals, the last to come: an older one has often left.
CREATE TEMP TABLE smaller_depot AS
SELECT DISTINCT ON (osm_id) c.siret, c.name, c.activity, c.town, b.area,
       ST_PointOnSurface(b.geometry) AS geometry, b.geometry AS building
  FROM depot_building b JOIN goods_company c ON ST_Intersects(b.geometry, c.geometry)
 ORDER BY osm_id, c.activity LIKE '52%', c.workforce DESC, c.opened DESC NULLS LAST, c.siret;

-- A company in two buildings drawn over each other: in the larger.
DELETE FROM smaller_depot one USING smaller_depot other
 WHERE one.siret = other.siret AND (one.area, one.ctid) < (other.area, other.ctid);

INSERT INTO smaller_depot
SELECT c.siret, c.name, c.activity, c.town, NULL, c.geometry, NULL
  FROM goods_company c
 WHERE c.siret IN (SELECT siret FROM extra.food_site WHERE activities LIKE '%0(CS)%')
   AND NOT EXISTS (SELECT 1 FROM smaller_depot s WHERE s.siret = c.siret)
   AND NOT EXISTS (SELECT 1 FROM extra.warehouse w WHERE w.siret = c.siret)
   AND NOT EXISTS (SELECT 1 FROM depot_building b WHERE ST_Intersects(b.geometry, c.geometry));

-- The zoom they all show from: too many further out.
INSERT INTO depot (id, name, use, basis, goods, tenants, why, said, url, activity, also_here,
                   rubriques, building_area, commune, from_zoom, geometry)
SELECT s.siret, s.name, coalesce(found.use, food.use, declared.use, 'unknown'),
       CASE WHEN found.use IS NOT NULL THEN found.basis
            WHEN food.use IS NOT NULL THEN 'food_list'
            WHEN declared.use IS NOT NULL THEN 'activity' END,
       found.goods, found.tenants, found.why, found.said, found.url, activity.label,
       also.names, '{}', s.area, s.town, 11, s.geometry
  FROM smaller_depot s
       LEFT JOIN depot_finding found ON found.depot = s.siret
       LEFT JOIN LATERAL (SELECT string_agg(DISTINCT c.name, ', ') AS names FROM goods_company c
                           WHERE ST_Intersects(s.building, c.geometry) AND c.name <> s.name) also ON true
       LEFT JOIN extra.activity activity ON activity.code = s.activity
       LEFT JOIN LATERAL (SELECT 'food_cold' AS use FROM extra.food_site f
                           WHERE f.siret = s.siret AND f.activities LIKE '%0(CS)%' LIMIT 1) food ON true
       LEFT JOIN LATERAL (SELECT use FROM depot_activity a WHERE s.activity ~ a.activities
                           ORDER BY rank LIMIT 1) declared ON true;
ANALYZE depot;
