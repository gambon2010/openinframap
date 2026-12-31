-- Fork: what was settled by hand of the official lists' entries (docs/plans/official-sites.md,
-- step 6), by official number: kept across updates of the lists. Read by official-ties.sql.
--
--   verdict  place  it's an OpenStreetMap object (osm_id: n, w or r and its number)
--            new    a place the map doesn't have, at the list's position
--            none   not a place to show; why says so
DROP TABLE IF EXISTS official_checked CASCADE;
CREATE TABLE official_checked (
    source text NOT NULL,
    number text NOT NULL,
    verdict text NOT NULL CHECK (verdict IN ('place', 'new', 'none')),
    osm_id text,
    why text NOT NULL,
    PRIMARY KEY (source, number)
);
