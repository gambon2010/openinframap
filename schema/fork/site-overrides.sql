-- Fork: every site whose kind we set by hand, from the lists of site-overrides-named.sql,
-- site-overrides-unnamed.sql, site-overrides-closed.sql, site-overrides-not-military.sql
-- and site-overrides-likely.sql
-- (what they may be is a note, their kind military_area). Each row: the OSM id
-- (imposm's: a relation's negative), the name it has in OSM (the override holds only
-- while it matches: renamed in OSM, it's looked at again; NULL for an unnamed one,
-- holding while it stays unnamed), the kind it is (one of site-kinds.sql's kinds, or
-- 'none': not a site at all, left out), the date, and why (shown in
-- the site's details on the map: written for its reader). What's inside one inherits
-- from it as from any military site (sites.sql).
--
-- Safe to run more than once; sites.sql reads it, so run sites.sql after changing a
-- list (a database rebuild does both).
CREATE OR REPLACE VIEW site_override (osm_id, name, kind, since, why) AS
    SELECT * FROM site_override_named
    UNION ALL SELECT * FROM site_override_unnamed
    UNION ALL SELECT * FROM site_override_closed
    UNION ALL SELECT * FROM site_override_not_military
    UNION ALL SELECT osm_id, name, 'military_area', since, why FROM site_override_likely;
